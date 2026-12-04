#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

for file in background.js background/*.js panel/*.js sidepanel*.js injected/*.js injected/selection/*.js plugin/server.js plugin/v2/*.js scripts/*.mjs scripts/lib/*.mjs; do
  node --check "$file"
done

for suite in worker-bootstrap domain opencode-client activity-service history-reconciliation-service delivery-policy annotation-delivery annotation-send-service done-replay-service screenshot-service queue-recrops-service annotation-composer-service connection-monitor claims-store tab-lifecycle persistence-repositories injected-ui-client legacy-annotation-service session-service queue-message-handlers selection-message-handlers session-message-handlers permission-message-handlers panel-state-service message-dispatcher message-listener panel-state panel-runtime panel-permission-presenter panel-selection-actions panel-selection-view panel-linked-header-view panel-formatters prompt-view done-presenter queue-presenter queue-actions queue-view history-view session-picker panel-composition injected-dom legacy-picker selection-view selection-attachments selection-mention-tokens selection-input-controller selection-hierarchy-view selection-composer-service selection-pointer-controller selection-page-scroll-lock panel-activity-monitor plugin-contracts plugin-routes plugin-http-handler plugin-session-service plugin-activity-service plugin-annotation-service architecture-guard architecture send-loss-proof done-replay done-ui selection-hierarchy; do
  node "scripts/verify-$suite.mjs"
done
