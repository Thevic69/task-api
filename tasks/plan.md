# Plano: API de tarefas com JWT

## Decisões
- Refresh token opaco (32 bytes aleatórios), guardado como SHA-256. Cada login cria uma `Session`.
- Rotação por `updateMany` condicional (`usedAt: null`). Reuso revoga a sessão.
- Cada requisição autenticada lê sessão e role no banco: logout e rebaixamento valem na hora.
- Tarefa de outro usuário responde 404.
- Schemas Zod estritos: campo desconhecido (ex.: `role`) é rejeitado.

## Riscos
- Prisma 7 exige driver adapter para SQLite (versões fixadas em 7.10.1).
- `effect` (transitiva do Prisma) tem alerta de segurança: fixada por `overrides`.
