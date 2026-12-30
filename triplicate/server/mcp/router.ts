import { getOAuthProtectedResourceMetadataUrl, mcpAuthMetadataRouter, requireBearerAuth } from '@modelcontextprotocol/express'
import { toNodeHandler } from '@modelcontextprotocol/node'
import { createMcpHandler, OAuthError, OAuthErrorCode } from '@modelcontextprotocol/server'
import { Router } from 'express'
import type { Account } from '../../shared/types.js'
import { config } from '../config.js'
import { findAccount } from '../models/accounts.js'
import { SCOPE, verifyAccessToken } from '../services/oauth.js'
import { buildMcpServer } from './tools.js'

const mcpUrl = new URL(config.mcpUrl)

export const mcpRoutes = Router()

mcpRoutes.use(
  mcpAuthMetadataRouter({
    resourceServerUrl: mcpUrl,
    resourceName: 'Triplicate',
    scopesSupported: [SCOPE],
    oauthMetadata: {
      issuer: config.publicUrl,
      authorization_endpoint: `${config.publicUrl}/oauth/authorize`,
      token_endpoint: `${config.publicUrl}/oauth/token`,
      registration_endpoint: `${config.publicUrl}/oauth/register`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: ['none'],
      code_challenge_methods_supported: ['S256'],
      scopes_supported: [SCOPE],
      authorization_response_iss_parameter_supported: true,
    },
  }),
)

const authenticate = requireBearerAuth({
  requiredScopes: [SCOPE],
  resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(mcpUrl),
  expectedResource: mcpUrl,
  verifier: {
    async verifyAccessToken(token) {
      const grant = await verifyAccessToken(token)
      const account = grant && (await findAccount(grant.accountId))
      if (!grant || !account) throw new OAuthError(OAuthErrorCode.InvalidToken, 'The access token is not valid.')
      return {
        token,
        clientId: grant.clientId,
        scopes: [SCOPE],
        expiresAt: Math.floor(grant.expiresAt.getTime() / 1000),
        resource: mcpUrl, // tokens are only ever issued for this server
        extra: { account },
      }
    },
  },
})

/** A fresh server per request, bound to the signed-in account. No session state, so any instance can answer any call. */
const handler = toNodeHandler(createMcpHandler((ctx) => buildMcpServer(ctx.authInfo!.extra!.account as Account)))

mcpRoutes.all('/mcp', authenticate, async (req, res) => {
  await handler(req, res, req.body)
})
