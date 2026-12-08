from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.dependencies import require_permission
from app.database.session import get_db
from app.models import Product
from app.repositories.business import get_or_404, products, product_categories
from app.schemas.common import Page, ProductCreate, ProductOut, ProductPatch, ProductSearch
from app.services import business

router = APIRouter(prefix='/products', tags=['Products'])


@router.get('', response_model=Page[ProductOut])
def search(params: Annotated[ProductSearch, Query()], db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('products.view'))):
    return products(db, params)


@router.get('/categories', response_model=list[str])
def categories(db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('products.view'))):
    return product_categories(db)


@router.get('/{product_id}', response_model=ProductOut)
def details(product_id: UUID, db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('products.view'))):
    return get_or_404(db, Product, product_id)


@router.post('', response_model=ProductOut, status_code=201)
def create(data: ProductCreate, db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('products.create'))):
    return business.create_product(db, user, data)


@router.patch('/{product_id}', response_model=ProductOut)
def update(product_id: UUID, data: ProductPatch, db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('products.update'))):
    return business.update_product(db, user, product_id, data)


@router.delete('/{product_id}', response_model=ProductOut)
def delete(product_id: UUID, db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('products.delete'))):
    return business.delete_product(db, user, product_id)
