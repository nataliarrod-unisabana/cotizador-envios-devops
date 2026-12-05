# Informe de seguridad: cotizador de envíos

Laboratorio Unidad 3. Autora: Natalia Rodríguez.

## Controles en el pipeline

| Momento | Herramienta | Qué revisa | Cuándo falla el pipeline |
|---|---|---|---|
| CI (cada push y PR) | SonarQube Cloud | Código propio: bugs, vulnerabilidades, *security hotspots*, cobertura | Quality gate en rojo |
| CI (cada push y PR) | Snyk (`snyk test`) | Dependencias npm contra la base de Snyk | Vulnerabilidad alta o crítica |
| CI (cada push y PR) | `npm audit --omit=dev` | Dependencias de producción contra la base de GitHub | Vulnerabilidad alta o crítica |
| CI (main) | Snyk (`snyk monitor`) | Registra el proyecto en snyk.io y avisa si aparece una vulnerabilidad nueva | No bloquea; alerta |
| Semanal | Dependabot | Versiones nuevas de dependencias y actions | Abre PRs de actualización |
| CD (Jenkins) | Trivy | Imagen Docker: sistema base Alpine y librerías empaquetadas | Vulnerabilidad crítica |
| Kubernetes | `securityContext` | Contenedor sin root, sin escalar privilegios, sistema de archivos de solo lectura, sin *capabilities* | El pod no arranca si se viola |

Resultados en vivo:

- SonarQube Cloud: [resumen del proyecto](https://sonarcloud.io/summary/overall?id=nataliarrod-unisabana_cotizador-envios-devops&branch=main)
- Snyk: resumen en cada ejecución del CI (pestaña *Summary*) y reporte JSON como artefacto `snyk-report` en [GitHub Actions](https://github.com/nataliarrod-unisabana/cotizador-envios-devops/actions/workflows/ci.yml)

## Hallazgos

| # | Herramienta | Hallazgo | Severidad | Estado | Corrección o recomendación |
|---|---|---|---|---|---|
| 1 | SonarQube | `npm ci` ejecuta scripts de instalación de terceros (riesgo de cadena de suministro) | Media | Corregido | `npm ci --ignore-scripts` en el CI y en el Dockerfile |
| 2 | SonarQube | Express expone el header `X-Powered-By` y revela la tecnología del servidor | Baja | Corregido | `app.disable('x-powered-by')` y una prueba que lo verifica |
| 3 | npm audit (PR #9) | `lodash@4.17.15`: *prototype pollution* | Alta | Bloqueado | El CI falló y el PR se cerró sin fusionar. Usar `lodash@4.17.21` o superior |
| 4 | npm audit (dependencias de desarrollo) | `cross-spawn@7.0.6` ([GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m)): inyección de comandos en Windows al lanzar archivos `.bat` | Crítica | Abierto, sin impacto en producción | Llega por `eslint` y `jest`; no está en la imagen (`npm ci --omit=dev`). Ejecutar `npm audit fix` y dejar que Dependabot lo mantenga |
| 5 | Snyk | 72 dependencias analizadas (`express`, `prom-client` y sus transitivas) | Ninguna | Sin hallazgos | Mantener `snyk monitor` en `main` para recibir alertas de vulnerabilidades nuevas ([captura](evidencias/11-ci-snyk.png)) |

Resultados actuales (4-dic-2026):

- **Snyk:** 72 dependencias, 0 críticas, 0 altas, 0 medias, 0 bajas ([CI](evidencias/11-ci-snyk.png), [snyk.io](evidencias/12-snyk-dashboard.png)).
- **SonarQube Cloud:** quality gate **Passed**; calificación A en seguridad, confiabilidad y mantenibilidad; 100 % de *security hotspots* revisados; 90,7 % de cobertura; 0 % de duplicación ([captura](evidencias/13-sonarqube.png)).
- **npm audit (producción):** 0 vulnerabilidades.

## Recomendaciones

1. **Proteger `main`** con los checks del CI (Sonar, Snyk, npm audit) como obligatorios, para que ningún hallazgo alto llegue al CD sin revisión.
2. **Fijar versiones en el pipeline**: Snyk (`snyk@1.1309.0`), Trivy (`0.57.1`) y k6 (`0.54.0`) ya están fijados; las actions se actualizan con Dependabot.
3. **Separar dependencias de desarrollo y de producción** en el análisis: el hallazgo 4 es crítico en abstracto pero no viaja a producción. Snyk y `npm audit --omit=dev` permiten tratarlo con otra prioridad sin ignorarlo.
4. **Credenciales fuera del repo**: `SONAR_TOKEN` y `SNYK_TOKEN` son secretos de GitHub; Docker Hub y `kubeconfig` son credenciales de Jenkins.
5. **Siguiente paso**: activar Snyk Code (análisis del código propio) y `snyk container test` sobre la imagen para cruzar resultados con Trivy, y añadir `NetworkPolicy` en Kubernetes para que solo Prometheus y el Service lleguen a los pods.
