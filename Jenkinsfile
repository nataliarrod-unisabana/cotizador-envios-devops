// CD: se dispara con el merge a main (el CI de GitHub Actions ya validó el código en el PR).
// Por qué Jenkins y no Actions para el CD: corre junto al clúster con sus propias credenciales
// (Docker Hub y kubeconfig guardadas en Jenkins), así que no quedan en el repo, y el paso
// `input` da la aprobación manual antes de producción (ver Tabla 3 del informe de arquitectura).
// Laboratorio U3: el destino es Kubernetes (namespaces cotizador-staging y cotizador).
pipeline {
  agent any

  environment {
    GCP_PROJECT = 'REEMPLAZAR_PROJECT_ID'
    REGION      = 'us-central1'
    REPO        = 'cotizador-envios'                 // repositorio en Artifact Registry
    SERVICE     = 'cotizador-envios'
    IMAGE       = "${REGION}-docker.pkg.dev/${GCP_PROJECT}/${REPO}/${SERVICE}:${GIT_COMMIT}"
  }

  options {
    timestamps()
    disableConcurrentBuilds()
  }

  stages {
    // Parte del commit exacto que pasó el CI.
    stage('Clonar repositorio') {
      steps {
        checkout scm
      }
    }

    // Una sola imagen, etiquetada con el SHA, que viaja igual a staging y producción.
    stage('Construir imagen Docker') {
      steps {
        sh 'docker build -t "$IMAGE" .'
      }
    }

    // Revisa el sistema operativo base y las librerías empaquetadas, que el CI no ve.
    stage('Escanear imagen (Trivy)') {
      steps {
        // Falla si hay vulnerabilidades CRITICAL
        sh '''
          docker run --rm -v /var/run/docker.sock:/var/run/docker.sock \
            aquasec/trivy:0.57.1 image --exit-code 1 --severity CRITICAL --no-progress "$IMAGE"
        '''
      }
    }

    // Requisito de la guía del laboratorio: la imagen también queda pública en Docker Hub.
    // El usuario y el token vienen de la credencial 'dockerhub' guardada en Jenkins, nunca del repo.
    stage('Publicar en Docker Hub') {
      when { branch 'main' }
      steps {
        withCredentials([usernamePassword(credentialsId: 'dockerhub',
                                          usernameVariable: 'DOCKERHUB_USER',
                                          passwordVariable: 'DOCKERHUB_TOKEN')]) {
          sh '''
            echo "$DOCKERHUB_TOKEN" | docker login -u "$DOCKERHUB_USER" --password-stdin
            docker tag "$IMAGE" "$DOCKERHUB_USER/$SERVICE:$GIT_COMMIT"
            docker push "$DOCKERHUB_USER/$SERVICE:$GIT_COMMIT"
            docker logout
            # Imagen que se despliega en Kubernetes (pública, cualquier clúster la puede descargar)
            echo "$DOCKERHUB_USER/$SERVICE:$GIT_COMMIT" > .imagen-desplegar
          '''
        }
      }
    }

    // Copia en GCP para un clúster GKE. Se salta mientras GCP_PROJECT no esté configurado,
    // así el pipeline también corre contra un clúster local (Docker Desktop o kind).
    stage('Publicar en Artifact Registry') {
      when {
        allOf {
          branch 'main'
          expression { env.GCP_PROJECT != 'REEMPLAZAR_PROJECT_ID' }
        }
      }
      steps {
        sh '''
          gcloud auth configure-docker "$REGION-docker.pkg.dev" --quiet
          docker push "$IMAGE"
        '''
      }
    }

    // Kubernetes: primero staging. La credencial 'kubeconfig' (archivo) apunta al clúster.
    // `rollout status` espera a que los pods nuevos pasen el readinessProbe; si no, el stage falla.
    stage('Desplegar en Kubernetes: staging') {
      when { branch 'main' }
      steps {
        withCredentials([file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG')]) {
          sh '''
            kubectl apply -k k8s/overlays/staging
            kubectl -n cotizador-staging set image deployment/cotizador-envios app="$(cat .imagen-desplegar)"
            kubectl -n cotizador-staging rollout status deployment/cotizador-envios --timeout=120s
          '''
        }
      }
    }

    // Los SLO (p95 < 500 ms, errores < 0,5 %) son la condición de paso; si fallan, se detiene.
    // k6 corre como pod dentro del clúster y le pega al Service de staging.
    stage('Pruebas de carga con SLO') {
      when { branch 'main' }
      steps {
        withCredentials([file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG')]) {
          sh '''
            kubectl -n cotizador-staging run "k6-$BUILD_NUMBER" -i --rm --restart=Never \
              --image=grafana/k6:0.54.0 --env BASE_URL=http://cotizador-envios \
              -- run - < loadtest/quote.js
          '''
        }
      }
    }

    // Control humano antes de afectar a compradores reales.
    stage('Aprobación para producción') {
      when { branch 'main' }
      steps {
        input message: '¿Liberar esta versión en producción?', ok: 'Liberar'
      }
    }

    // Rolling update con maxUnavailable: 0 (ver k8s/base/deployment.yaml): los pods viejos
    // solo se retiran cuando los nuevos están listos. Si el rollout falla, se revierte solo.
    stage('Desplegar en Kubernetes: producción') {
      when { branch 'main' }
      steps {
        withCredentials([file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG')]) {
          sh '''
            kubectl apply -k k8s/overlays/produccion
            kubectl -n cotizador set image deployment/cotizador-envios app="$(cat .imagen-desplegar)"
            if ! kubectl -n cotizador rollout status deployment/cotizador-envios --timeout=180s; then
              echo "Rollout fallido: se vuelve a la revisión anterior"
              kubectl -n cotizador rollout undo deployment/cotizador-envios
              exit 1
            fi
          '''
        }
      }
    }
  }

  post {
    failure {
      echo 'El pipeline falló. Producción sigue en la revisión anterior.'
    }
  }
}
