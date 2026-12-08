from abc import ABC, abstractmethod
from collections.abc import Iterator
from typing import Any

import httpx
from openai import APIConnectionError, APIError, APIResponseValidationError, APITimeoutError, ContentFilterFinishReasonError, LengthFinishReasonError, OpenAI, RateLimitError
from pydantic import BaseModel, ValidationError

from app.core.config import get_settings


class LLMError(Exception):
    """Only fixed public messages/codes cross the provider boundary."""
    def __init__(self, code: str, status_code: int, message: str):
        self.code, self.status_code, self.message = code, status_code, message
        super().__init__(code)


class LLMProvider(ABC):
    @abstractmethod
    def structured(self, system: str, payload: dict, response_model: type[BaseModel]) -> Any:
        """Return untrusted structured data. No tools or database handles are supplied."""
        raise NotImplementedError


class OpenAIProvider(LLMProvider):
    def __init__(self, settings, client=None):
        self.model = settings.llm_model
        self.client = client or OpenAI(
            api_key=settings.llm_api_key.get_secret_value(), base_url=settings.llm_base_url,
            timeout=httpx.Timeout(settings.llm_timeout_seconds, connect=min(5, settings.llm_timeout_seconds)),
            max_retries=settings.llm_max_retries,
        )

    def structured(self, system, payload, response_model):
        import json
        try:
            completion = self.client.chat.completions.parse(
                model=self.model,
                messages=[{'role': 'system', 'content': system},
                          {'role': 'user', 'content': json.dumps(payload, ensure_ascii=False)}],
                response_format=response_model,
                max_completion_tokens=3000,
            )
            message = completion.choices[0].message
            if message.refusal or message.parsed is None:
                raise LLMError('llm_invalid_response', 502, 'The model did not return a valid intent. Please rephrase.')
            return message.parsed.model_dump(mode='json')
        except APITimeoutError:
            raise LLMError('llm_timeout', 504, 'The language provider timed out. Please try again.') from None
        except RateLimitError:
            raise LLMError('llm_rate_limited', 503, 'The language provider is temporarily rate limited. Please try again later.') from None
        except APIResponseValidationError:
            raise LLMError('llm_invalid_response', 502, 'The model returned an invalid structured response.') from None
        except (APIConnectionError, APIError):
            raise LLMError('llm_unavailable', 503, 'The language provider is unavailable or misconfigured.') from None
        except (ValueError, ValidationError, IndexError, AttributeError, LengthFinishReasonError, ContentFilterFinishReasonError):
            raise LLMError('llm_invalid_response', 502, 'The model returned an invalid structured response.') from None

    def close(self):
        self.client.close()


def get_llm_provider() -> Iterator[LLMProvider]:
    """Lazy configuration keeps existing APIs usable without an LLM credential."""
    settings = get_settings()
    if (settings.llm_provider != 'openai' or not settings.llm_api_key
            or not settings.llm_api_key.get_secret_value().strip() or not settings.llm_model.strip()):
        raise LLMError('llm_not_configured', 503, 'Configure the LLM provider, model, and a separate API credential.')
    provider = OpenAIProvider(settings)
    try:
        yield provider
    finally:
        provider.close()
