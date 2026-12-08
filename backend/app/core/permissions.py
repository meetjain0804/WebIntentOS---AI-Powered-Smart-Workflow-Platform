from fastapi import HTTPException

PERMISSIONS = [
    'products.view', 'products.create', 'products.update', 'products.delete',
    'payments.view', 'payments.investigate', 'reports.view', 'reports.generate',
    'workflows.view', 'workflows.execute', 'workflows.approve',
    'users.manage', 'roles.manage', 'audit.view',
]
ROLE_PERMISSIONS = {
    'Admin': set(PERMISSIONS),
    'Manager': set(PERMISSIONS) - {'users.manage', 'roles.manage', 'products.delete'},
    'Support': {'products.view', 'payments.view', 'payments.investigate', 'workflows.view', 'workflows.execute'},
}


def permissions_for(user):
    return {p.permission_key for role in user.roles for p in role.permissions}


def check_permission(user, permission):
    if not user.is_active or permission not in permissions_for(user):
        raise HTTPException(403, f'Missing permission: {permission}')


def is_admin(user):
    return user.is_active and 'roles.manage' in permissions_for(user)


def check_owner(resource, user):
    if resource.user_id != user.id and not is_admin(user):
        raise HTTPException(404, 'Resource not found')
