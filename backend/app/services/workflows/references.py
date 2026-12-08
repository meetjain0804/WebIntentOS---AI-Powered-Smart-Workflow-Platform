"""Allowlisted, typed values passed between registered workflow actions."""

from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Callable
from uuid import UUID

from fastapi import HTTPException

from app.services.actions.registry import registry


@dataclass(frozen=True)
class ReferenceRule:
    source_action: str
    target_action: str
    target_input: str
    placeholder: object
    extract: Callable[[dict], object]


def first_payment_reference(data: dict) -> str:
    items = data.get('items')
    if not isinstance(items, list) or not items or not isinstance(items[0], dict):
        raise HTTPException(404, 'No matching payment was found for the next step')
    reference = items[0].get('payment_reference')
    if not isinstance(reference, str) or not reference:
        raise HTTPException(409, 'Payment search returned an invalid reference')
    return reference


def cheapest_product_ids(data: dict) -> list[str]:
    items = data.get('items')
    if not isinstance(items, list) or len(items) < 2:
        raise HTTPException(409, 'Fewer than two matching products were found. Change the filters or price limit and try again.')
    ranked = []
    for item in items:
        if not isinstance(item, dict):
            raise HTTPException(409, 'Product search returned invalid records')
        try:
            identity = UUID(str(item['id']))
            price = Decimal(str(item['price']))
        except (KeyError, ValueError, InvalidOperation, TypeError):
            raise HTTPException(409, 'Product search returned invalid prices or identifiers') from None
        if not price.is_finite() or price < 0:
            raise HTTPException(409, 'Product search returned invalid prices or identifiers')
        ranked.append((price, str(identity)))
    ranked.sort()
    ids = [identity for _, identity in ranked[:2]]
    if len(set(ids)) != 2:
        raise HTTPException(409, 'Product search returned duplicate identifiers')
    return ids


def selected_product_ids(data: dict) -> list[str]:
    ids = data.get('product_ids')
    if not isinstance(ids, list) or len(ids) != 2:
        raise HTTPException(409, 'The product selection did not identify two products')
    try:
        selected = [str(UUID(str(identity))) for identity in ids]
    except (TypeError, ValueError):
        raise HTTPException(409, 'The product selection returned invalid identifiers') from None
    if len(set(selected)) != 2:
        raise HTTPException(409, 'The product selection returned duplicate identifiers')
    return selected


_UUIDS = ['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002']

REFERENCE_RULES = {
    'first_payment_reference': [
        ReferenceRule('payments.search', target, 'payment_reference', 'PAY-REFERENCE', first_payment_reference)
        for target in ('payments.get_details', 'payments.get_timeline', 'payments.get_failure_context')
    ],
    'cheapest_product_ids': [
        ReferenceRule('products.search', 'products.select_cheapest', 'product_ids', _UUIDS, cheapest_product_ids),
    ],
    'selected_product_ids': [
        ReferenceRule('products.select_cheapest', 'products.compare', 'product_ids', _UUIDS, selected_product_ids),
    ],
}


def reference_rule(field, source_action, target_action, target_input):
    for rule in REFERENCE_RULES.get(field, []):
        if (rule.source_action, rule.target_action, rule.target_input) == (source_action, target_action, target_input):
            return rule
    raise HTTPException(422, 'Invalid or unsupported step output reference')


def validate_reference(step, target, reference, by_key):
    source = by_key.get(reference.source_step)
    if target in step.inputs or source is None or reference.source_step not in step.depends_on:
        raise HTTPException(422, 'Invalid or unsupported step output reference')
    if reference.field == 'cheapest_product_ids' and any((
            source.inputs.get('sort_by') != 'price', source.inputs.get('sort_order') != 'asc',
            source.inputs.get('page') != 1, source.inputs.get('page_size') != 2)):
        raise HTTPException(422, 'Cheapest-product mapping requires price-ascending search on the first page of two products')
    return reference_rule(reference.field, source.action_name, step.action_name, target)


def resolve_references(step, outputs, by_key):
    values = dict(step.inputs)
    for target, reference in step.input_refs.items():
        source = outputs.get(reference.source_step)
        if source is None or source.get('status') != 'completed':
            raise HTTPException(409, 'Referenced workflow step has not completed')
        data = source.get('data')
        if not isinstance(data, dict):
            raise HTTPException(409, 'Referenced workflow step returned invalid data')
        rule = validate_reference(step, target, reference, by_key)
        values[target] = rule.extract(data)
    # Validate the actual mapped values at the last possible point before execution.
    registry.validate(step.action_name, values)
    return values
