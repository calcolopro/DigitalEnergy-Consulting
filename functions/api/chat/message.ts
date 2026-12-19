import { message, type Env } from '../../../server/chat/handlers.ts'

export const onRequestPost = (ctx: { request: Request; env: Env }) => message(ctx.request, ctx.env)
