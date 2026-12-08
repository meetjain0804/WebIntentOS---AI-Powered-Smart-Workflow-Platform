from app.schemas.common import Plan, PlanStep
from app.services.intent.errors import NeedsClarification


class DynamicWorkflowPlanner:
    """Compile selected operations against live registry schemas; never invoke handlers."""

    def plan(self, intent: dict, allowed_actions: list[dict]) -> Plan:
        # This implements the existing WorkflowPlanner protocol. Entity/date resolution
        # is performed before calling it and supplied as trusted backend inputs.
        operations = list(dict.fromkeys(intent['requested_operations']))
        metadata = {item['name']: item for item in allowed_actions}
        inputs = intent['resolved_inputs']
        products = intent['resolved_product_ids']
        reference = intent['resolved_payment_reference']
        if intent.get('dynamic_product_comparison'):
            names = ('products.search', 'products.select_cheapest', 'products.compare')
            if any(name not in metadata for name in names):
                raise NeedsClarification('Product search and comparison are not available for this account.')
            properties = metadata['products.search']['input_schema']['properties']
            search_inputs = {key: value for key, value in inputs.items() if key in properties}
            if set(inputs) - set(search_inputs):
                raise NeedsClarification('Some requested filters are not supported by product search.')
            return Plan(steps=[
                PlanStep(key='search_products', action_name='products.search', inputs=search_inputs),
                PlanStep(key='select_cheapest', action_name='products.select_cheapest',
                         input_refs={'product_ids': {'source_step': 'search_products',
                                                     'field': 'cheapest_product_ids'}},
                         depends_on=['search_products']),
                PlanStep(key='compare_products', action_name='products.compare',
                         input_refs={'product_ids': {'source_step': 'select_cheapest',
                                                     'field': 'selected_product_ids'}},
                         depends_on=['select_cheapest']),
            ])
        steps = []
        consumed = set()
        search_step_key = None
        for name in operations:
            if name not in metadata:
                # Authorization occurs before resolution, never silently omit an operation.
                raise NeedsClarification('This operation is not available for planning.')
            properties = metadata[name]['input_schema']['properties']
            values = {key: value for key, value in inputs.items() if key in properties}
            consumed.update(values)
            if 'product_ids' in properties:
                values['product_ids'] = products
            if 'payment_reference' in properties:
                if reference is not None:
                    values['payment_reference'] = reference
            if 'product_id' in properties:
                variants = [{**values, 'product_id': identity} for identity in products]
            else:
                variants = [values]
            for variant in variants:
                key = f'step_{len(steps) + 1}'
                if name == 'payments.search':
                    search_step_key = key
                refs = {}
                dependencies = []
                if 'payment_reference' in properties and reference is None:
                    if not search_step_key or name != 'payments.get_failure_context':
                        raise NeedsClarification('A payment reference is required for this action.')
                    refs = {'payment_reference': {'source_step': search_step_key,
                                                  'field': 'first_payment_reference'}}
                    dependencies = [search_step_key]
                steps.append(PlanStep(key=key, action_name=name, inputs=variant,
                                      input_refs=refs, depends_on=dependencies))
        if set(inputs) - consumed:
            raise NeedsClarification('Some requested filters or sorting are not supported by these operations. Please narrow or revise the instruction.')
        if not steps or len(steps) > 50:
            raise NeedsClarification('Please narrow the request to at most 50 literal workflow steps.')
        return Plan(steps=steps)
