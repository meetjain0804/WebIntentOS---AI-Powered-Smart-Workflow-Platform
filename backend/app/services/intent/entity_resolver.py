from dataclasses import dataclass, field
import re
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select

from app.models import Payment, Product
from app.core.permissions import check_permission
from app.repositories.business import get_or_404
from app.services.intent.errors import NeedsClarification


@dataclass
class ResolvedEntities:
    product_ids: list[UUID] = field(default_factory=list)
    payment_reference: str | None = None


def source_mentions(value: str, source: str) -> bool:
    return bool(re.search(r'(?<!\w)' + re.escape(value) + r'(?!\w)', source, re.IGNORECASE))


class EntityResolver:
    """Run after action authorization. Resolve locally; never return records to the LLM."""

    def resolve(self, db, user, intent, request, actions, allow_payment_reference_from_result=False,
                allow_product_ids_from_result=False) -> ResolvedEntities:
        for action in actions:
            check_permission(user, action.permission)
        context = request.context
        source = '\n'.join([request.message] + [h.content for h in context.conversation_history if h.role == 'user'])
        fields = set().union(*(set(action.input_model.model_fields) for action in actions))
        result = ResolvedEntities()
        if 'product_id' in fields or 'product_ids' in fields:
            references = intent.entities.product_references
            if intent.entities.use_selection:
                if references:
                    raise NeedsClarification('Please choose either the selected products or explicitly named products.')
                if not context.selected_product_ids:
                    raise NeedsClarification('Which products would you like to use? Select them or provide their UUIDs or exact names.')
                result.product_ids = [self._product_id(db, identity) for identity in context.selected_product_ids]
            else:
                for reference in references:
                    if not source_mentions(reference, source):
                        raise NeedsClarification('Please supply the product UUID or exact name in your instruction.')
                    try:
                        identity = UUID(reference)
                    except ValueError:
                        # Exact, case-insensitive names only; no guessing from fuzzy matches.
                        matches = db.scalars(select(Product.id).where(func.lower(Product.name) == reference.lower()).limit(2)).all()
                        if len(matches) != 1:
                            raise NeedsClarification('A product name is missing or ambiguous. Please select the product or provide its UUID.')
                        identity = matches[0]
                    result.product_ids.append(self._product_id(db, identity))
            if not result.product_ids and not allow_product_ids_from_result:
                raise NeedsClarification('Which products would you like to use? Select them or provide their UUIDs or exact names.')
            if len(set(result.product_ids)) != len(result.product_ids):
                raise NeedsClarification('Please select distinct products.')
            if 'product_ids' in fields and len(result.product_ids) < 2 and not allow_product_ids_from_result:
                raise NeedsClarification('Please select at least two distinct products to compare.')
        if 'payment_reference' in fields:
            reference = intent.entities.payment_reference
            if intent.entities.use_selection:
                selected = None
                if context.selected_payment_id:
                    selected = self._payment_id(db, context.selected_payment_id)
                selected_reference = context.selected_payment_reference
                if selected and selected_reference and selected.payment_reference != selected_reference:
                    raise NeedsClarification('The selected payment ID and reference disagree. Please select the payment again.')
                selected_reference = selected.payment_reference if selected else selected_reference
                if reference and reference != selected_reference:
                    raise NeedsClarification('The named payment and selected payment disagree. Which should I use?')
                reference = selected_reference
            elif reference and not source_mentions(reference, source):
                raise NeedsClarification('Please supply the payment reference in your instruction or select the payment.')
            if not reference and allow_payment_reference_from_result:
                return result
            if not reference:
                raise NeedsClarification('Which payment should I investigate? Supply its reference or select a payment.')
            identity = db.scalar(select(Payment.id).where(Payment.payment_reference == reference))
            if identity is None:
                raise NeedsClarification('That payment could not be found. Please check the reference or select a payment.')
            result.payment_reference = reference
        return result

    @staticmethod
    def _product_id(db, identity):
        try:
            return get_or_404(db, Product, identity).id
        except HTTPException:
            raise NeedsClarification('A selected product no longer exists. Please select the products again.') from None

    @staticmethod
    def _payment_id(db, identity):
        try:
            return get_or_404(db, Payment, identity)
        except HTTPException:
            raise NeedsClarification('The selected payment no longer exists. Please select a payment again.') from None
