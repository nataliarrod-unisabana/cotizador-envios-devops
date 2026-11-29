# Cotizador de envíos: proyecto Fundamentos DevOps

API que calcula el costo y los días estimados de un envío. Es el servicio del caso de estudio del grupo, inspirado en Mercado Envíos (Mercado Libre). Implementa la arquitectura de herramientas de la Actividad 2.

**Laboratorio Unidad 2 (CI/CD).** Autora: Natalia Rodríguez. La arquitectura base (Actividad 2) se diseñó en grupo con José Haider Barreto y Sergio Luis Atencio.

| Enlace | |
|---|---|
| Ejecuciones del CI | [GitHub Actions](https://github.com/nataliarrod-unisabana/cotizador-envios-devops/actions) |
| Análisis estático | [SonarQube Cloud](https://sonarcloud.io/project/overview?id=nataliarrod-unisabana_cotizador-envios-devops) |
| Arquitectura (Actividad 2) | [Informe](docs/Informe_Arquitectura_DevOps.pdf) · [Diagrama](docs/arquitectura.png) |
| Evidencias | [docs/evidencias](docs/evidencias) |

![Arquitectura DevOps](docs/arquitectura.png)

## La API

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/health` | Estado del servicio |
| POST | `/quotes` | Cotiza un envío |

```bash
curl -X POST http://localhost:8080/quotes \
  -H 'Content-Type: application/json' \
  -d '{"originZip":"110111","destinationZip":"050001","weightKg":2}'
# {"cost":9900,"currency":"COP","estimatedDays":2}
```

## Correr en local

```bash
npm ci
npm run lint
npm test          # pruebas unitarias con cobertura
npm start         # http://localhost:8080

# o con Docker, la misma imagen que va a staging y producción
docker build -t cotizador-envios .
docker run -p 8080:8080 cotizador-envios
```

## Flujo CI/CD

```
PR / push ──► GitHub Actions (CI) ──► merge a main ──► Jenkins (CD)
              lint                                     clonar
              pruebas unitarias                        docker build
              npm audit (dependencias)                 Trivy (falla si hay CRITICAL)
              SonarQube Cloud
              (quality gate)                           push a Docker Hub
                                                       push a Artifact Registry
                                                       deploy Cloud Run staging
                                                       pruebas de carga k6 (SLO)
                                                       aprobación manual
                                                       producción 10 % ──► 100 %
```

### CI: GitHub Actions (`.github/workflows/ci.yml`)

Corre en cada push y en cada pull request a `main` (también se puede lanzar a mano desde la pestaña Actions):

1. Checkout del código.
2. Instalación de dependencias (`npm ci`).
3. Lint (ESLint).
4. Pruebas unitarias con cobertura (Jest).
5. Escaneo de dependencias (`npm audit --omit=dev --audit-level=high`). Falla si una dependencia de producción tiene vulnerabilidades altas o críticas.
6. Análisis estático con SonarQube Cloud. Si el quality gate falla, el check falla y el PR no se puede fusionar (con la rama `main` protegida).

### CD: Jenkins (`Jenkinsfile`)

Se dispara con el merge a `main`. Jenkins corre en GCP con una cuenta de servicio, así que no hay credenciales en el repositorio. Según el alcance del laboratorio, el CD se **define** en el `Jenkinsfile` pero no se ejecuta.

| Stage | Qué hace |
|---|---|
| Clonar repositorio | `checkout scm` |
| Construir imagen Docker | Imagen etiquetada con el SHA del commit |
| Escanear imagen (Trivy) | Detiene el pipeline si hay vulnerabilidades críticas |
| Publicar en Docker Hub | `docker push` con la credencial `dockerhub` de Jenkins (pedido por la guía) |
| Publicar en Artifact Registry | `docker push` |
| Desplegar en staging | `gcloud run deploy cotizador-envios-staging` |
| Pruebas de carga con SLO | k6 con p95 < 500 ms y errores < 0,5 % como condición de paso |
| Aprobación para producción | Paso `input` manual |
| Producción: 10 % del tráfico | Nueva revisión con tag `canary` al 10 % |
| Producción: 100 % del tráfico | Si los SLO se mantienen, `--to-latest`. El rollback es devolver el tráfico a la revisión anterior |

## Herramientas y justificación

| Fase | Herramienta | Por qué en este caso |
|---|---|---|
| Código y revisión | GitHub (ramas cortas + pull requests) | El PR es el punto donde el equipo revisa y donde corre el CI |
| CI | GitHub Actions | Corre junto al código en cada push y PR, sin servidores que mantener; el pipeline es YAML versionado |
| Pruebas | Jest + Supertest, ESLint | Estándar en Node.js; generan la cobertura que lee Sonar |
| Análisis estático | SonarQube Cloud | Quality gate que bloquea el merge si baja la calidad o aparecen problemas de seguridad |
| Dependencias | npm audit + Dependabot | `npm audit` corta el PR si hay una vulnerabilidad alta; Dependabot abre PRs de actualización cada semana |
| CD | Jenkins | Corre dentro de GCP con cuenta de servicio (sin llaves en el repo) y permite aprobación manual (`input`) |
| Empaquetado y seguridad de imagen | Docker + Trivy | Una sola imagen inmutable; Trivy revisa el sistema base y librerías que el CI no ve |
| Registro y despliegue | Artifact Registry + Cloud Run | Misma nube e IAM; staging y producción con liberación gradual 10 % → 100 % |
| Pruebas de carga | k6 | Los SLO del servicio son la condición de paso en staging |

## Cambios respecto a la arquitectura

- **Se añadió `npm audit` al CI.** La arquitectura cubría dependencias con Dependabot (semanal) y Trivy (sobre la imagen, en el CD). `npm audit` adelanta el control al PR, antes del merge, sin instalar herramientas extra.
- **Docker Hub además de Artifact Registry.** La guía del laboratorio pide publicar la imagen en Docker Hub; la arquitectura usa Artifact Registry (misma nube e IAM que Cloud Run). El Jenkinsfile hace las dos cosas: Docker Hub con una credencial guardada en Jenkins y Artifact Registry con la cuenta de servicio de GCP.
- **El CD se define pero no se ejecuta**, como indica el alcance del laboratorio. Los valores de GCP (`GCP_PROJECT`) quedan como marcadores.

## Evidencias

Capturas en [`docs/evidencias`](docs/evidencias), en el orden en que se construyó el proyecto. El [historial de commits](https://github.com/nataliarrod-unisabana/cotizador-envios-devops/commits/main) muestra cada paso.

### 1. Validación local

Antes de configurar el CI, se validó el servicio en local: lint y pruebas con cobertura (9 pruebas en ese momento; la décima se agregó al corregir los hallazgos de Sonar).

![Lint y pruebas en local](docs/evidencias/01-tests-local.png)

La API respondiendo en local: `GET /health` y `POST /quotes`.

![API en local](docs/evidencias/02-api-local.png)

### 2. CI con GitHub Actions

Primera ejecución del workflow al hacer push a `main` (lint y pruebas).

![Primera ejecución del CI](docs/evidencias/03-primer-ci.png)

Pipeline completo: checkout, instalación con `npm ci --ignore-scripts`, lint, pruebas con cobertura, `npm audit` y SonarQube Cloud, todo en verde.

![Etapas del CI](docs/evidencias/04-etapas-ci.png)

### 3. Escaneo de dependencias

`npm audit --omit=dev --audit-level=high` sin vulnerabilidades en las dependencias de producción.

![npm audit](docs/evidencias/05-npm-audit.png)

Dependabot abre PRs semanales para dependencias npm y GitHub Actions; cada PR pasa por el mismo CI antes de poder fusionarse.

![PRs de Dependabot](docs/evidencias/05a-dependabot.png)

### 4. Análisis estático con SonarQube Cloud

El primer análisis encontró 2 problemas de seguridad (calificación C):

| Hallazgo | Severidad | Corrección (commit `fix: corrige hallazgos de seguridad de SonarQube`) |
|---|---|---|
| `npm ci` en el CI ejecuta scripts de instalación de terceros | Media | `npm ci --ignore-scripts` en el CI y en el Dockerfile |
| Express expone el header `X-Powered-By` | Baja | `app.disable('x-powered-by')` y una prueba que lo verifica |

![Primer análisis con hallazgos](docs/evidencias/06a-sonar-issues.png)

Después de la corrección: quality gate **Passed**, 0 issues y 88,5 % de cobertura.

![Quality gate en verde](docs/evidencias/06-sonarqube.png)

### 5. El CI bloquea una dependencia vulnerable

Para probar el control, se abrió el PR #9 con `lodash@4.17.15` (vulnerabilidades altas conocidas). Los checks fallan y la protección de la rama `main` impide el merge. El PR se cerró sin fusionar.

![PR bloqueado](docs/evidencias/07-pr-bloqueado.png)

![npm audit detecta lodash](docs/evidencias/08-audit-lodash.png)

### 6. Definición del CD con Jenkins

`Jenkinsfile` versionado en el repositorio, con un comentario que justifica cada stage.

![Jenkinsfile](docs/evidencias/09-jenkinsfile.png)

Stage de publicación en Docker Hub; la credencial vive en Jenkins, nunca en el repositorio.

![Stage Docker Hub](docs/evidencias/09b-jenkinsfile-dockerhub.png)

### 7. Historial del repositorio

![Historial de commits](docs/evidencias/10-historial.png)

## Configuración

- **SonarQube Cloud:** proyecto importado desde GitHub, análisis automático desactivado, `sonar.organization` y `sonar.projectKey` en `sonar-project.properties` y `SONAR_TOKEN` como secreto del repo. Sin el secreto, el paso se salta.
- **GCP (para ejecutar el CD):** repositorio `cotizador-envios` en Artifact Registry y el ID del proyecto en `GCP_PROJECT` del `Jenkinsfile`.
- **Jenkins (para ejecutar el CD):** pipeline multibranch apuntando a este repo, con Docker y `gcloud` en el agente, y una credencial `dockerhub` (usuario + token de Docker Hub).
- **Dependabot** (`.github/dependabot.yml`) revisa dependencias y actions cada semana.

## Próximas fases

Monitoreo con Cloud Monitoring y Prometheus/Grafana, e infraestructura con Terraform.
