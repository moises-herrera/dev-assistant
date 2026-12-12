## Revisión de código: Consulta de usuario y cálculo de descuento

Dos funciones cortas pero con problemas importantes — una tiene una vulnerabilidad crítica de seguridad y ambas tienen oportunidades claras de mejora.

---

## 🐛 Bugs

**`getUser` no maneja el caso de usuario no encontrado.**
Si el `id` no existe, `result[0]` devuelve `undefined` silenciosamente, lo que puede causar errores difíciles de rastrear más adelante.

---

## 🔒 Seguridad

**SQL Injection — crítico.**
Concatenar `id` directamente en el query es una vulnerabilidad grave. Un atacante puede pasar algo como `1 OR 1=1` y obtener todos los usuarios.

```javascript
// ❌ Vulnerable
const query = "SELECT * FROM users WHERE id = " + id;

// ✅ Usar consultas parametrizadas SIEMPRE
async function getUser(id) {
  if (!id) throw new Error("ID es requerido");

  const query = "SELECT * FROM users WHERE id = ?"; // o $1 en PostgreSQL
  const result = await db.query(query, [id]);

  if (!result[0]) return null; // manejo explícito de "no encontrado"
  return result[0];
}
```

---

## ⚠️ Sugerencias

**1. Usar `===` en lugar de `==`**
El operador `==` hace coerción de tipos y puede dar resultados inesperados en JavaScript.

```javascript
// ❌ Comparación débil
if (tipo == "vip")

// ✅ Comparación estricta
if (tipo === "vip")
```

**2. `calcularDescuento` — reemplazar if/else encadenado con un mapa de descuentos**
Es más fácil de mantener: agregar un nuevo tipo solo requiere una línea.

```javascript
// ✅ Más limpio y extensible
function calcularDescuento(precio, tipo) {
  const DESCUENTOS = {
    vip: 0.8,
    regular: 0.9,
  };

  if (precio < 0) throw new Error("El precio no puede ser negativo");

  const factor = DESCUENTOS[tipo] ?? 1; // 1 = sin descuento
  return precio * factor;
}
```

**3. `getUser` debería seleccionar solo las columnas necesarias**
`SELECT *` trae datos innecesarios (y potencialmente sensibles como contraseñas hasheadas).

```javascript
// ✅ Explícito y seguro
const query = "SELECT id, nombre, email, rol FROM users WHERE id = ?";
```

---

## ✅ Bien hecho

- Buen uso de `async/await` — código asíncrono limpio y legible.
- Los nombres de funciones son claros y descriptivos.
- La lógica de negocio está separada de la capa de datos — buena separación de responsabilidades.

---

## Calificación: 4/10

El esqueleto del código es sólido, pero la vulnerabilidad de SQL Injection es un blocker absoluto antes de ir a producción. ¡La buena noticia es que todos los problemas son fáciles de corregir y el fix te llevará menos de 15 minutos!