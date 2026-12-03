import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiHeader,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SESSION_COOKIE_DOC } from '../auth/session-policy.js';
import { Roles } from '../tenancy/tenant-context.js';

/**
 * Controllers de clientes, sedes y equipos: empresa activa obligatoria y solo
 * propietario o coordinador. El técnico no accede hasta las órdenes (Hito 3).
 */
export const CustomersApi = () =>
  applyDecorators(
    Roles('OWNER', 'COORDINATOR'),
    ApiCookieAuth(SESSION_COOKIE_DOC),
    ApiHeader({ name: 'X-Tenant', required: true, description: 'Slug de la empresa activa' }),
    ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' }),
    ApiBadRequestResponse({ description: 'TENANT_REQUIRED, o un id que no es UUID' }),
    ApiForbiddenResponse({ description: 'TENANT_SUSPENDED o FORBIDDEN_ROLE (el técnico no accede)' }),
  );
