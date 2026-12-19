import { contact, type Env } from '../../../server/chat/handlers.ts'

export const onRequestPost = (ctx: { request: Request; env: Env }) => contact(ctx.request, ctx.env)
