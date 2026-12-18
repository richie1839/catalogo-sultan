# Catálogo Sultán Promocionales

Sitio público: https://richie1839.github.io/catalogo-sultan/
Panel de edición: https://richie1839.github.io/catalogo-sultan/admin/

## Cómo editar
1. Abre el panel y entra con tu usuario (`richie1839`), el repositorio (`catalogo-sultan`) y un token de GitHub.
2. Crear token: GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.
   - Repository access: *Only select repositories* → `catalogo-sultan`
   - Permissions → Repository permissions → **Contents: Read and write**
3. Edita productos, precios, colores, fotos, estado (Visible / Soon / Oculto) y letreros.
4. Presiona **Publicar cambios**. El sitio se actualiza en 1–2 minutos.

Para dar acceso a otra persona del equipo: Settings del repositorio → Collaborators → Add people. Esa persona crea su propio token.

## Archivos
- `catalog.json`: todos los productos, categorías y datos de contacto.
- `img/`: fotos.
- `index.html`, `app.js`, `styles.css`: sitio público.
- `admin/`: panel de edición.
