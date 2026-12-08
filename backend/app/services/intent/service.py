import logging
import re
from datetime import timezone
from decimal import Decimal, InvalidOperation
from time import perf_counter
from uuid import uuid4

from fastapi import HTTPException
from pydantic import ValidationError

from app.core.permissions import check_permission, permissions_for
from app.schemas.common import DraftCreate
from app.schemas.common import ProductPatch
from app.schemas.intent import ClarificationResponse, DateSelection, ReadyResponse, WorkflowPreview
from app.services.actions.registry import registry
from app.services.audit.service import record
from app.services.intent.dates import resolve_dates
from app.services.intent.engine import IntentEngine
from app.services.intent.entity_resolver import EntityResolver
from app.services.intent.errors import NeedsClarification
from app.services.llm.provider import LLMError
from app.services.planner.workflow_planner import DynamicWorkflowPlanner
from app.services.workflows.service import create_draft
from app.models import Product

logger = logging.getLogger(__name__)


def product_update_changes(intent, request):
    values = intent.product_updates.model_dump(exclude_none=True)
    if not values:
        raise NeedsClarification('Which product fields and new values should I update?')
    try:
        changes = ProductPatch.model_validate(values)
    except ValidationError as exc:
        fields = ', '.join('.'.join(map(str, error['loc'])) + ': ' + error['msg'] for error in exc.errors())
        raise NeedsClarification(f'Invalid product update: {fields}. Please provide valid values.') from None
    source = '\n'.join([request.message] + [entry.content for entry in request.context.conversation_history if entry.role == 'user'])
    numeric_tokens = []
    for token in re.findall(r'(?<![\w.])\d[\d,]*(?:\.\d+)?(?!\w)', source):
        try:
            numeric_tokens.append(Decimal(token.replace(',', '')))
        except InvalidOperation:
            continue
    for field, value in changes.model_dump(exclude_unset=True).items():
        field_language = {
            'name': r'\b(rename|name)\b',
            'description': r'\bdescription\b',
            'category': r'\bcategory\b',
            'price': r'\b(price|cost)\b',
            'rating': r'\brating\b',
            'stock_quantity': r'\b(stock|availability|available|unavailable)\b',
            'is_active': r'\b(activate|active|restore|enable|deactivate|inactive|archive|disable)\b',
        }
        if not re.search(field_language[field], source, re.I):
            raise NeedsClarification(f'Please explicitly request a change to the product {field.replace("_", " ")}.')
        if field in {'price', 'rating', 'stock_quantity'}:
            if field == 'stock_quantity' and value == 0 and re.search(r'\b(out of stock|unavailable|zero stock)\b', source, re.I):
                continue
            if Decimal(value) not in numeric_tokens:
                raise NeedsClarification(f'Please state the new {field.replace("_", " ")} explicitly in your instruction.')
        elif field == 'is_active':
            pattern = r'\b(activate|active|restore|enable)\b' if value else r'\b(deactivate|inactive|archive|disable)\b'
            if not re.search(pattern, source, re.I):
                raise NeedsClarification('Please explicitly say whether to activate or deactivate the product.')
        elif value.casefold() not in source.casefold():
            raise NeedsClarification(f'Please state the new {field} text explicitly in your instruction.')
    return changes


def model_context(context):
    """No database records, selected UUIDs, user identity, or credentials leave here."""
    return {
        'current_route': context.current_route,
        'selected_product_count': len(context.selected_product_ids),
        'has_selected_payment': bool(context.selected_payment_id or context.selected_payment_reference),
        'active_filters': context.active_filters.model_dump(mode='json', exclude_none=True),
        'current_sorting': context.current_sorting.model_dump(mode='json', exclude_none=True),
        'timezone': context.timezone,
        'history': [h.model_dump() for h in context.conversation_history],
    }


def plan_instruction(db, user, request, provider):
    started = perf_counter()
    correlation_id = uuid4()
    event = {'status': 'started', 'intent_name': None, 'actions': [], 'draft_id': None,
             'correlation_id': str(correlation_id)}
    try:
        check_permission(user, 'workflows.execute')
        available = [a.metadata().model_dump() for a in registry.list() if a.permission in permissions_for(user)]
        engine = IntentEngine(provider, [a.name for a in registry.list()], available)
        intent = engine.understand(request.message, model_context(request.context))
        event['intent_name'] = intent.intent_name
        event['actions'] = intent.requested_operations
        actions = [registry.lookup(name) for name in intent.requested_operations]
        # Reject denied operations even if the model also asks a clarification question.
        for action in actions:
            check_permission(user, action.permission)
        if intent.requires_clarification or intent.intent_name == 'clarification':
            raise NeedsClarification(intent.clarification_question or 'Please specify the records and operation you want.')
        if not actions:
            raise LLMError('llm_invalid_response', 502, 'The model did not select an operation.')
        if any(action.name == 'products.update' for action in actions) and intent.intent_name != 'update_product':
            raise NeedsClarification('Please describe the product update and its new values clearly.')
        domains = {a.name.split('.')[0] for a in actions}
        expected_domain = {'product': 'products', 'payment': 'payments', 'report': 'reports'}.get(intent.entity_type)
        if domains != {expected_domain}:
            raise NeedsClarification('Please request operations for one domain at a time: products, payments, or reports.')
        dynamic_payment = (
            intent.requires_previous_result and
            intent.requested_operations == ['payments.search', 'payments.get_failure_context'] and
            intent.entities.payment_reference is None and not intent.entities.use_selection
        )
        product_sequence = intent.requested_operations in (
            ['products.search', 'products.compare'],
            ['products.search', 'products.select_cheapest', 'products.compare'])
        dynamic_product = (product_sequence and intent.intent_name == 'compare_products'
                           and not intent.entities.product_references and not intent.entities.use_selection
                           and bool(re.search(r'\b(two|2)\b', request.message, re.I))
                           and bool(re.search(r'\b(cheapest|lowest[- ]priced|least expensive)\b', request.message, re.I)))
        if intent.requires_previous_result and not (dynamic_payment or dynamic_product):
            raise NeedsClarification('This workflow needs an unsupported result mapping. Please run the search first, then select the record.')
        if dynamic_product:
            check_permission(user, registry.lookup('products.select_cheapest').permission)
            event['actions'] = ['products.search', 'products.select_cheapest', 'products.compare']
        entities = EntityResolver().resolve(db, user, intent, request, actions,
                                            allow_payment_reference_from_result=dynamic_payment,
                                            allow_product_ids_from_result=dynamic_product)
        inputs = {}
        if any(action.name == 'products.update' for action in actions):
            if len(entities.product_ids) != 1:
                raise NeedsClarification('Please identify exactly one product to update.')
            changes = product_update_changes(intent, request)
            product = db.get(Product, entities.product_ids[0])
            inputs['changes'] = changes.model_dump(mode='json', exclude_unset=True)
            inputs['expected_updated_at'] = (product.updated_at if product.updated_at.tzinfo
                                             else product.updated_at.replace(tzinfo=timezone.utc)).isoformat()
        elif intent.product_updates.model_dump(exclude_none=True):
            raise NeedsClarification('Please specify a product update operation for the proposed changes.')
        if intent.use_active_filters:
            expected_route = '/' + expected_domain
            if request.context.current_route != expected_route:
                raise NeedsClarification('Please open the relevant page and provide its current filters, or specify filters explicitly.')
            inputs.update(request.context.active_filters.model_dump(mode='json', exclude_none=True))
            inputs.update(request.context.current_sorting.model_dump(mode='json', exclude_none=True))
        inputs.update(intent.filters.model_dump(mode='json', exclude_none=True))
        inputs.update(intent.sorting.model_dump(mode='json', exclude_none=True))
        if dynamic_payment:
            if not re.search(r'\b(highest|largest|biggest|top)\b', request.message, re.I):
                raise NeedsClarification('Please specify how to choose a payment from the search results.')
            inputs['sort_by'] = 'amount'
            inputs['sort_order'] = 'desc'
            inputs['page_size'] = 1
        if dynamic_product:
            # The first page is the global cheapest pair under the validated filters.
            inputs['sort_by'] = 'price'
            inputs['sort_order'] = 'asc'
            inputs['page'] = 1
            inputs['page_size'] = 2
        dates = intent.dates
        if (dates.expression or dates.start_date or dates.end_date) and (
                intent.filters.start_date or intent.filters.end_date):
            raise NeedsClarification('Please supply the date range once, either as a relative period or explicit dates.')
        if not dates.expression and not dates.start_date and not dates.end_date:
            dates = DateSelection(start_date=inputs.get('start_date'), end_date=inputs.get('end_date'), basis=dates.basis)
        resolved_dates = resolve_dates(dates, request.context.timezone)
        if resolved_dates:
            inputs.update(resolved_dates.model_dump(mode='json'))
        elif expected_domain == 'reports':
            raise NeedsClarification('Which date range should the report cover? For example, last month or explicit start and end dates.')
        data = intent.model_dump(mode='json')
        data.update(resolved_inputs=inputs, resolved_product_ids=[str(identity) for identity in entities.product_ids],
                    resolved_payment_reference=entities.payment_reference,
                    dynamic_product_comparison=dynamic_product)
        plan = DynamicWorkflowPlanner().plan(data, available)
        # The existing service remains the single plan validator and persistence boundary.
        draft = create_draft(db, user, DraftCreate(workflow_name=intent.intent_name.replace('_', ' ').title(),
            original_prompt=request.message, intent_json=data, plan=plan), correlation_id=correlation_id)
        event.update(status='ready', draft_id=str(draft.id))
        record(db, user, 'intent.plan', 'workflow_draft', draft.id,
               details={**event, 'duration_ms': round((perf_counter() - started) * 1000)},
               correlation_id=draft.id)
        return ReadyResponse(intent=intent, workflow=WorkflowPreview(draft_id=draft.id,
            workflow_name=draft.workflow_name, requires_confirmation=draft.requires_confirmation, steps=plan.steps),
            date_semantics=(f'Calendar labels resolved in {request.context.timezone}; actions use inclusive UTC dates '
                            f'{resolved_dates.start_date} through {resolved_dates.end_date}.') if resolved_dates else None)
    except NeedsClarification as exc:
        event['status'] = 'needs_clarification'
        record(db, user, 'intent.clarification', 'intent_request', status='needs_clarification',
               details={'intent_name': event['intent_name'], 'actions': event['actions']},
               correlation_id=correlation_id)
        return ClarificationResponse(question=exc.question)
    except LLMError as exc:
        event.update(status='provider_error', error_code=exc.code)
        db.rollback()
        record(db, user, 'intent.provider_error', 'intent_request', status='failed',
               details={'error_code': exc.code}, correlation_id=correlation_id)
        db.commit()
        raise
    except HTTPException as exc:
        event.update(status='validation_failed', error_code=f'http_{exc.status_code}')
        db.rollback()
        record(db, user, 'intent.validation_failed', 'intent_request', status='failed',
               details={'error_code': f'http_{exc.status_code}'}, correlation_id=correlation_id)
        db.commit()
        raise
    finally:
        # Never log raw prompt, history, references, provider bodies, or exceptions.
        event['duration_ms'] = round((perf_counter() - started) * 1000)
        logger.info('intent_plan %s', event)
