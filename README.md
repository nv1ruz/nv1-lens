# nv1-lens

Una página `/nv1-lens` para OpenCode que muestra qué squad, agent y route se lleva
los tokens, y qué hacer al respecto. Lee la base del host read-only: no escribe,
no llama a un model y no manda nada fuera de la máquina.

- Estado: alpha — 0.0.0, sin publicar
- Requisitos: Node 24, OpenCode 2
- Licencia: MIT

## Instalación

```sh
opencode plugin add opencode-nv1-lens@latest
```

Hasta que el paquete esté en npm, instalalo desde una copia local: los pasos y el
rollback están en el [playbook](docs/playbook.md). El comando agrega un plugin a tu configuración
de OpenCode y lo instala en el cache; después reiniciá la terminal.

## Uso mínimo

Corré `/nv1-lens`, o elegí "Usage stats" en la paleta. La página abre en las últimas 24
horas del proyecto actual: el resumen, y debajo las recomendaciones con su cifra.
Después el detalle: los squads con sus agents anidados (el primario como `· own` y
los delegados debajo), los proyectos cuando mirás todos, los models, el route
(cómo se repartió el trabajo), las sessions más caras y el context de la más
grande.

Izquierda y derecha cambian el período; `s` cicla entre este proyecto, esta
session y todos los proyectos; `c` cambia la session que mide la sección de
Context; `h` oculta títulos de sessions y nombres de proyecto; `r` recalcula;
`Esc` vuelve.

## Documentación

| Busco | Voy a |
| --- | --- |
| Por qué una cifra es lo que es | [Diseño](docs/decisions.md) |
| Cómo está cableado el paquete | [Arquitectura](ARCHITECTURE.md) |
| Cómo verificar una cifra, y qué se midió | [Verificación](docs/checklist.md) |
| Las reglas cuando toco el código | [Operación](AGENTS.md) |
| Se rompió algo | [Playbook](docs/playbook.md) |

## Qué no hace

- No escribe, no llama a un model, no usa la red.
- No inventaria agents declarados: muestra lo que corrió, no lo que está
  configurado.
- No agrega en el tiempo: cada cifra pertenece a un período.
