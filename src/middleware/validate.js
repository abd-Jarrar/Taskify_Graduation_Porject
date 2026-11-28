// validate({ body, query, params }) parses each part with its zod schema and
// replaces it with the cleaned value (trimmed, lowercased, coerced, unknown keys dropped).
export const validate = (schemas) => (req, res, next) => {
  try {
    for (const part of ['params', 'query', 'body']) {
      if (schemas[part]) req[part] = schemas[part].parse(req[part]);
    }
    next();
  } catch (err) {
    next(err);
  }
};
