'use strict';

const { ApiError } = require('../../../src/utils/ApiError');

describe('ApiError', () => {
  it('is an instance of Error', () => {
    const err = new ApiError(400, 'bad request');
    expect(err).toBeInstanceOf(Error);
  });

  it('stores statusCode and message', () => {
    const err = new ApiError(422, 'unprocessable');
    expect(err.statusCode).toBe(422);
    expect(err.message).toBe('unprocessable');
  });

  it('stores optional errors array', () => {
    const errors = [{ field: 'email', message: 'required' }];
    const err = new ApiError(400, 'validation failed', errors);
    expect(err.errors).toEqual(errors);
  });

  it('defaults errors to null', () => {
    const err = new ApiError(500, 'oops');
    expect(err.errors).toBeNull();
  });

  describe('static factories', () => {
    const cases = [
      ['badRequest',      400, 'bad req'],
      ['unauthorized',    401, 'Unauthorized'],
      ['forbidden',       403, 'Forbidden'],
      ['notFound',        404, 'Not found'],
      ['conflict',        409, 'dup'],
      ['unprocessable',   422, 'unprocessable'],
      ['tooManyRequests', 429, 'Too many requests'],
      ['internal',        500, 'Internal server error'],
    ];

    test.each(cases)('ApiError.%s() returns correct statusCode', (method, code) => {
      const err = ApiError[method]('test message');
      expect(err.statusCode).toBe(code);
      expect(err).toBeInstanceOf(ApiError);
    });

    it('badRequest() attaches errors array', () => {
      const errors = [{ field: 'name', message: 'required' }];
      const err = ApiError.badRequest('fail', errors);
      expect(err.errors).toEqual(errors);
    });

    it('unauthorized() uses default message when none given', () => {
      expect(ApiError.unauthorized().message).toBe('Unauthorized');
    });

    it('notFound() accepts custom message', () => {
      expect(ApiError.notFound('User not found.').message).toBe('User not found.');
    });
  });
});
