from typing import Protocol

from app.schemas.common import Plan
from app.schemas.intent import StructuredIntent


class IntentService(Protocol):
    def understand(self, instruction: str, context: dict) -> StructuredIntent:
        """Classify intent without database execution authority."""
        ...


class WorkflowPlanner(Protocol):
    def plan(self, intent: dict, allowed_actions: list[dict]) -> Plan:
        """Plans must pass the same validation and policy checks as manual plans."""
        ...
