import type { ValidationError } from '@nestjs/common';
import { flattenValidationErrors } from './validation.js';

describe('flattenValidationErrors', () => {
  it('aplana errores anidados con rutas con punto', () => {
    const errors: ValidationError[] = [
      { property: 'email', constraints: { isEmail: 'email must be an email' }, children: [] },
      {
        property: 'address',
        children: [
          { property: 'city', constraints: { isNotEmpty: 'city should not be empty' }, children: [] },
        ],
      },
    ];

    expect(flattenValidationErrors(errors)).toEqual({
      email: ['email must be an email'],
      'address.city': ['city should not be empty'],
    });
  });
});
