'use strict';

const { z } = require('zod');
const { validate } = require('../../../src/middlewares/validate');

const mockRes = () => ({});
const mockNext = () => jest.fn();

const schema = z.object({
  body: z.object({
    email: z.string().email(),
    age:   z.number().int().min(18),
  }),
  query:  z.object({}).optional(),
  params: z.object({}).optional(),
});

describe('validate middleware', () => {
  it('attaches req.validated and calls next() on valid input', () => {
    const req  = { body: { email: 'a@b.com', age: 25 }, query: {}, params: {} };
    const next = mockNext();

    validate(schema)(req, mockRes(), next);

    expect(next).toHaveBeenCalledWith(); // called with no error
    expect(req.validated.body).toEqual({ email: 'a@b.com', age: 25 });
  });

  it('calls next(ApiError) with status 400 when body is invalid', () => {
    const req  = { body: { email: 'not-an-email', age: 25 }, query: {}, params: {} };
    const next = mockNext();

    validate(schema)(req, mockRes(), next);

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 400, message: 'Validation failed' })
    );
  });

  it('includes field-level errors array on validation failure', () => {
    const req  = { body: { email: 'bad', age: 10 }, query: {}, params: {} };
    const next = mockNext();

    validate(schema)(req, mockRes(), next);

    const err = next.mock.calls[0][0];
    expect(Array.isArray(err.errors)).toBe(true);
    expect(err.errors.length).toBeGreaterThan(0);
    expect(err.errors[0]).toHaveProperty('field');
    expect(err.errors[0]).toHaveProperty('message');
  });

  it('calls next(ApiError 400) when required body fields are missing', () => {
    const req  = { body: {}, query: {}, params: {} };
    const next = mockNext();

    validate(schema)(req, mockRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
  });
});
