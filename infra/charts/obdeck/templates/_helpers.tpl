{{- define "obdeck.labels" -}}
app.kubernetes.io/part-of: obdeck
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end }}

{{/* Image of a component. The tag is required, so a release always names its version. */}}
{{- define "obdeck.image" -}}
{{- $tag := required (printf "%s.tag is required" .component) (index .root.Values .component).tag -}}
image: {{ .root.Values.image.registry }}obdeck-{{ .component }}:{{ $tag }}
imagePullPolicy: {{ .root.Values.image.pullPolicy }}
{{- end }}

{{- define "obdeck.podSecurity" -}}
automountServiceAccountToken: false
enableServiceLinks: false
securityContext:
  runAsNonRoot: true
  seccompProfile:
    type: RuntimeDefault
{{- end }}

{{- define "obdeck.containerSecurity" -}}
securityContext:
  allowPrivilegeEscalation: false
  readOnlyRootFilesystem: true
  capabilities:
    drop: [ALL]
{{- end }}

{{/*
Connection to the database as environment variables. `user` selects the credentials:
"api" for the restricted role, "app" for the owner, which is the name the operator uses.
*/}}
{{- define "obdeck.databaseEnv" -}}
{{- $cluster := .root.Values.database.cluster -}}
- name: DB_USER
  valueFrom:
    secretKeyRef:
      name: {{ $cluster }}-{{ .user }}
      key: username
- name: DB_PASSWORD
  valueFrom:
    secretKeyRef:
      name: {{ $cluster }}-{{ .user }}
      key: password
- name: {{ .variable }}
  value: postgres://$(DB_USER):$(DB_PASSWORD)@{{ $cluster }}-rw:5432/obdeck?sslmode=verify-full&sslrootcert=/etc/database/ca.crt
{{- end }}

{{- define "obdeck.databaseMount" -}}
- name: database-ca
  mountPath: /etc/database
  readOnly: true
{{- end }}

{{- define "obdeck.databaseVolume" -}}
- name: database-ca
  secret:
    secretName: {{ .Values.database.cluster }}-ca
    items:
      # The secret also holds the private key, which stays out of the pod.
      - key: ca.crt
        path: ca.crt
{{- end }}
