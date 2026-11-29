// CD: se dispara con el merge a main (el CI de GitHub Actions ya validó el código en el PR).
// Por qué Jenkins y no Actions para el CD: corre dentro de GCP con una cuenta de servicio,
// así que las credenciales de producción no salen de la nube ni quedan en el repo, y el paso
// `input` da la aprobación manual antes de producción (ver Tabla 3 del informe de arquitectura).
// Alcance del laboratorio: este pipeline se define, no se ejecuta.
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
          '''
        }
      }
    }

    // Misma nube y permisos IAM que Cloud Run; la imagen queda versionada e inmutable.
    stage('Publicar en Artifact Registry') {
      when { branch 'main' }
      steps {
        sh '''
          gcloud auth configure-docker "$REGION-docker.pkg.dev" --quiet
          docker push "$IMAGE"
        '''
      }
    }

    // Ambiente previo a producción para probar la versión con tráfico sintético.
    stage('Desplegar en staging') {
      when { branch 'main' }
      steps {
        sh '''
          gcloud run deploy "$SERVICE-staging" --image "$IMAGE" \
            --project "$GCP_PROJECT" --region "$REGION" --allow-unauthenticated --quiet
        '''
      }
    }

    // Los SLO (p95 < 500 ms, errores < 0,5 %) son la condición de paso; si fallan, se detiene.
    stage('Pruebas de carga con SLO') {
      when { branch 'main' }
      steps {
        sh '''
          STAGING_URL=$(gcloud run services describe "$SERVICE-staging" \
            --project "$GCP_PROJECT" --region "$REGION" --format 'value(status.url)')
          docker run --rm -i -e BASE_URL="$STAGING_URL" grafana/k6:0.54.0 run - < loadtest/quote.js
        '''
      }
    }

    // Control humano antes de afectar a compradores reales.
    stage('Aprobación para producción') {
      when { branch 'main' }
      steps {
        input message: '¿Liberar esta versión en producción?', ok: 'Liberar'
      }
    }

    // Liberación gradual: si algo falla, solo lo ve el 10 % del tráfico.
    stage('Producción: 10 % del tráfico') {
      when { branch 'main' }
      steps {
        // La nueva revisión entra sin tráfico y luego recibe el 10 %
        sh '''
          gcloud run deploy "$SERVICE" --image "$IMAGE" \
            --project "$GCP_PROJECT" --region "$REGION" --allow-unauthenticated \
            --no-traffic --tag canary --quiet
          gcloud run services update-traffic "$SERVICE" \
            --project "$GCP_PROJECT" --region "$REGION" --to-tags canary=10
        '''
      }
    }

    // Se promueve tras confirmar los SLO; el rollback es devolver el tráfico a la revisión anterior.
    stage('Producción: 100 % del tráfico') {
      when { branch 'main' }
      steps {
        input message: '¿Los SLO se mantienen con el 10 %? Pasar al 100 %', ok: 'Promover'
        sh '''
          gcloud run services update-traffic "$SERVICE" \
            --project "$GCP_PROJECT" --region "$REGION" --to-latest
        '''
      }
    }
  }

  post {
    failure {
      echo 'El pipeline falló. Producción sigue en la revisión anterior.'
    }
  }
}
