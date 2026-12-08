from dataclasses import dataclass
from typing import Any, Callable, Literal
from uuid import UUID

from fastapi import HTTPException
from pydantic import BaseModel, ValidationError
from sqlalchemy.orm import Session

from app.models import User
from app.schemas.common import Schema
from app.services.policy.service import policy
from app.services.verification.service import ResultVerifier


class ActionResult(Schema):
    action_name: str
    status: Literal['completed', 'failed']
    data: Any = None
    error: str | None = None


class ActionMetadata(Schema):
    name: str
    description: str
    input_schema: dict
    required_permission: str
    risk: Literal['low', 'medium', 'high']
    requires_confirmation: bool
    idempotent: bool


@dataclass(frozen=True)
class ActionContext:
    db: Session
    user: User
    run_id: UUID | None = None
    approved: bool = False


@dataclass(frozen=True)
class Action:
    name: str
    description: str
    input_model: type[BaseModel]
    permission: str
    risk: Literal['low', 'medium', 'high']
    requires_confirmation: bool
    idempotent: bool
    handler: Callable

    def metadata(self):
        return ActionMetadata(name=self.name, description=self.description,
            input_schema=self.input_model.model_json_schema(), required_permission=self.permission,
            risk=self.risk, requires_confirmation=self.requires_confirmation, idempotent=self.idempotent)


class ActionRegistry:
    def __init__(self):
        self._actions: dict[str, Action] = {}

    def register(self, action: Action):
        if action.name in self._actions:
            raise ValueError(f'Duplicate action: {action.name}')
        self._actions[action.name] = action

    def lookup(self, name):
        if name not in self._actions:
            raise HTTPException(422, f'Unknown action: {name}')
        return self._actions[name]

    def list(self):
        return list(self._actions.values())

    def validate(self, name, inputs):
        action = self.lookup(name)
        try:
            return action.input_model.model_validate(inputs)
        except ValidationError as exc:
            # Do not echo arbitrary submitted values, which may contain secrets.
            fields = ', '.join('.'.join(map(str, e['loc'])) for e in exc.errors())
            raise HTTPException(422, f'Invalid input for {name}: {fields}') from exc

    def execute(self, name, inputs, context: ActionContext):
        action = self.lookup(name)
        policy.authorize(context.user, action, context.approved)
        validated = self.validate(name, inputs)
        data = action.handler(context, validated)
        return ActionResult(action_name=name, status='completed', data=ResultVerifier().verify(data))


registry = ActionRegistry()
