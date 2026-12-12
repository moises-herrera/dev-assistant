# Revisión de Código

Encontré varios problemas importantes. Te los detallo:

## 🔴 Problemas Críticos

### 1. Inyección SQL (Vulnerabilidad de Seguridad)
```javascript
// ❌ PELIGROSO: Concatenación directa de parámetros
const query = "SELECT * FROM users WHERE id = " + id;

// ✅ CORRECTO: Usar consultas parametrizadas
async function getUser(id) {
  const query = "SELECT * FROM users WHERE id = ?";
  const result = await db.query(query, [id]);
  return result[0];
}
```
> Un atacante podría pasar `1 OR 1=1` como `id` y obtener **todos los usuarios**.

---

## 🟡 Problemas Moderados

### 2. Sin validación de entrada ni manejo de errores
```javascript
// ✅ CORRECTO: Validar y manejar errores
async function getUser(id) {
  if (!id || typeof id !== "number" || id <= 0) {
    throw new Error("ID inválido");
  }

  try {
    const query = "SELECT * FROM users WHERE id = ?";
    const result = await db.query(query, [id]);
    return result[0] ?? null; // Retorna null si no existe
  } catch (error) {
    console.error("Error al obtener usuario:", error);
    throw error;
  }
}
```

### 3. Uso de `==` en lugar de `===`
```javascript
// ❌ Comparación débil (type coercion)
if (tipo == "vip")

// ✅ Comparación estricta
if (tipo === "vip")
```

---

## 🔵 Mejoras de Calidad

### 4. Magic numbers y lógica mejorable en `calcularDescuento`
```javascript
// ✅ Más limpio, escalable y sin números mágicos
const DESCUENTOS = {
  vip: 0.80,
  regular: 0.90,
};

function calcularDescuento(precio, tipo) {
  if (typeof precio !== "number" || precio < 0) {
    throw new Error("Precio inválido");
  }

  const factor = DESCUENTOS[tipo] ?? 1;
  return precio * factor;
}
```

---

## Resumen

| # | Problema | Severidad |
|---|----------|-----------|
| 1 | Inyección SQL | 🔴 Crítico |
| 2 | Sin manejo de errores | 🟡 Moderado |
| 3 | Falta validación de inputs | 🟡 Moderado |
| 4 | Uso de `==` en vez de `===` | 🟡 Moderado |
| 5 | Magic numbers | 🔵 Mejora |

El problema más urgente a corregir es la **inyección SQL**, ya que representa un riesgo de seguridad inmediato.