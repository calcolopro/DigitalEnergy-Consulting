import { start, type Env } from '../../../server/chat/handlers.ts'

export const onRequestPost = (ctx: { request: Request; env: Env }) => start(ctx.request, ctx.env)
