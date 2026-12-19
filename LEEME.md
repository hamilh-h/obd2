# Tablero OBD

App Android para leer cualquier auto con OBD2 (casi todos los nafteros desde 2008-2010)
usando un sensor ELM327 Bluetooth.

- Tablero con relojes: RPM, velocidad, temperatura del motor, batería, combustible,
  carga, acelerador, aire de admisión, MAP, avance y aceite.
  Solo se prenden los que tu auto informa; el resto dice N/D.
- Fallas: lee confirmadas, pendientes y permanentes, con explicación en español,
  gravedad (Grave / Revisar pronto / Leve) y qué hacer. Permite borrarlas.
- Datos: todos los valores en vivo en una lista.
- Modo demo para probar sin auto.

## Sacar el APK (se compila en GitHub)

1. Creá un repo vacío en GitHub llamado `TableroOBD`.
2. Dentro de esta carpeta:

```
git init
git add .
git commit -m "Tablero OBD"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/TableroOBD.git
git push -u origin main
```

3. En el repo: pestaña **Actions** → "Compilar APK" → esperá el tilde verde (2-4 min)
   → abajo en **Artifacts** bajá `TableroOBD-apk` (es un zip con `app-debug.apk`).
4. Pasalo al celular e instalalo (te va a pedir permitir "orígenes desconocidos").

## Usarlo

1. Enchufá el sensor y poné el contacto.
2. Emparejalo en Ajustes → Bluetooth (PIN 1234 o 0000).
3. Abrí la app → Conexión → Buscar sensor → Conectar.

Funciona con sensores ELM327 Bluetooth clásicos (los más comunes). Los que son
solo Bluetooth LE (algunos "iOS") no aparecen en la lista de emparejados.
