import type { Context } from "hono";
import type {
  ClientErrorStatusCode,
  ServerErrorStatusCode,
} from "hono/utils/http-status";

// RFC 9457 Problem Details: the body of every API error response (api/CONVENTIONS.md).
// app.onError, app.notFound and the validation hook all answer through problemResponse.

export const problemContentType = "application/problem+json";

export type ProblemStatus = ClientErrorStatusCode | ServerErrorStatusCode;

/** One failing request field, so web can show the message beside it. */
export interface FieldError {
  field: string;
  message: string;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: ProblemStatus;
  detail?: string;
  errors?: FieldError[];
}

export interface ProblemInit {
  status: ProblemStatus;
  type?: string;
  title?: string;
  detail?: string;
  errors?: FieldError[];
  /**
   * Extension members of the problem type, such as the handle a handle-taken problem names.
   * They are added to the body beside the standard members, which they never replace.
   */
  extensions?: Record<string, unknown>;
  /**
   * Response headers the problem type defines, such as a rate-limit answer's Retry-After.
   * They go on the response, never in the body.
   */
  headers?: Record<string, string>;
}

const titles: Partial<Record<ProblemStatus, string>> = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  409: "Conflict",
  413: "Content Too Large",
  422: "Unprocessable Content",
  429: "Too Many Requests",
  500: "Internal Server Error",
};

/** Builds a Problem Details body. With no type, it is about:blank and the title is the status phrase. */
export const problem = ({
  status,
  type,
  title,
  detail,
  errors,
  extensions,
}: ProblemInit): ProblemDetails => ({
  ...extensions,
  type: type ?? "about:blank",
  title: title ?? titles[status] ?? "Error",
  status,
  ...(detail === undefined ? {} : { detail }),
  ...(errors === undefined ? {} : { errors }),
});

/** The one way an error response is written. Headers the problem defines are added to it. */
export const problemResponse = (
  c: Context,
  details: ProblemDetails,
  headers: Record<string, string> = {},
) =>
  c.body(JSON.stringify(details), details.status, {
    ...headers,
    "Content-Type": problemContentType,
  });

/**
 * An anticipated failure. Throw it from a handler or middleware; app.onError turns it into
 * its Problem Details response.
 */
export class ProblemError extends Error {
  readonly problem: ProblemDetails;
  /** Response headers the problem type defines. Empty for most problems. */
  readonly headers: Readonly<Record<string, string>>;

  constructor(init: ProblemInit) {
    const details = problem(init);
    super(details.detail ?? details.title);
    this.name = "ProblemError";
    this.problem = details;
    this.headers = { ...init.headers };
  }
}
