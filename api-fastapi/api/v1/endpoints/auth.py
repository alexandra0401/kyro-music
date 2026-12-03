from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from core.database import get_db
from core.security import create_access_token, get_current_active_user
from models.user import User
from schemas.user import Token, UserCreate, UserOut
from service.auth_service import AuthService
from service.user_service import UserService

router = APIRouter()

# Quien se registra por su cuenta solo puede ser oyente o artista.
# soporte / finanzas / admin los asigna únicamente un administrador (igual que en la app Kyro).
ROLES_AUTOREGISTRO = {"oyente", "artista"}


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def registrar(usuario: UserCreate, db: Session = Depends(get_db)):
    """Crea una cuenta nueva (con sus monedas de bienvenida). La contraseña se guarda cifrada y nunca se devuelve."""
    if usuario.role not in ROLES_AUTOREGISTRO:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solo puedes registrarte como 'oyente' o 'artista'.")
    servicio = UserService(db)
    if servicio.get_by_email(usuario.email):
        raise HTTPException(status.HTTP_409_CONFLICT, "El correo electrónico ya está registrado.")
    if usuario.celular and servicio.get_by_celular(usuario.celular):
        raise HTTPException(status.HTTP_409_CONFLICT, "Ese celular ya está registrado.")
    return servicio.create(usuario)


@router.post("/login", response_model=Token)
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    """Inicia sesión. En el campo 'username' del formulario se escribe el CORREO."""
    usuario = AuthService(db).autenticar_usuario(form_data.username, form_data.password)
    if not usuario:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Credenciales de acceso incorrectas.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not usuario.is_active:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Usuario inactivo")
    token = create_access_token(data={"sub": str(usuario.id), "role": usuario.role})
    return {"access_token": token, "token_type": "bearer"}


@router.get("/me", response_model=UserOut)
def mi_perfil(current_user: User = Depends(get_current_active_user)):
    """Devuelve los datos del usuario dueño del token."""
    return current_user
