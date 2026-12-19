import { confirm, type Env } from '../../../server/chat/handlers.ts'

export const onRequestPost = (ctx: { request: Request; env: Env }) => confirm(ctx.request, ctx.env)
