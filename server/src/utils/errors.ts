/** Error with an HTTP status the admin routes pass straight to the client. */
export class RcHttpError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}
