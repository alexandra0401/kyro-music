from datetime import date


def correo_clave(correo: str) -> str:
    """Huella del correo (igual que la app Kyro): en Gmail los puntos y lo que va tras un '+' no cuentan.

    jenny.bautista+kyro@gmail.com == jennybautista@gmail.com  →  así no se abren cuentas repetidas con variantes.
    """
    usuario, _, dominio = correo.strip().lower().partition("@")
    if dominio in ("gmail.com", "googlemail.com"):
        return usuario.split("+")[0].replace(".", "") + "@gmail.com"
    return f"{usuario}@{dominio}"


def hoy() -> str:
    return date.today().isoformat()
