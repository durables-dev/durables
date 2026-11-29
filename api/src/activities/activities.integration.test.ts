import { env, exports } from "cloudflare:workers";
import { afterEach, describe, expect, test, vi } from "vitest";
import { generateSnippets } from "../snippets/snippets";
import {
  seedAccount,
  seedChips,
  seedDeprecation,
  seedDescription,
  seedRemoval,
  seedVersion,
} from "../storage/seed";
import {
  Storage,
  type Address,
  type VersionDocument,
} from "../storage/storage";
import type { ListingResponse, VersionResponse } from "./responses";

// Reading a published activity over HTTP, against real local D1 and R2. Tests assert the
// cache headers each response carries, not that the edge honours them (api/CONVENTIONS.md).

const problemContentType = "application/problem+json";
const longCache = "public, max-age=31536000, immutable";
const shortCache = "public, max-age=0, s-maxage=60";

const storage = () => new Storage(env.DB, env.DOCUMENTS);

const facts: VersionDocument["facts"] = {
  sdk: "Python",
  activity: { name: "charge_card", line: 7 },
  input: "ChargeRequest",
  output: "ChargeResult",
  runsAs: "async",
  nonRetryableErrors: [{ line: 12 }],
  configurationRead: [{ name: "STRIPE_API_KEY", line: 9 }],
  dependencies: [{ name: "stripe", line: 2 }],
  heartbeats: [{ line: 8 }],
};

const description = "Charges a card through Stripe and returns the charge.";

/** A new address under a handle that exists, with a name no other test uses. */
const newAddress = async (): Promise<Address> => ({
  handle: (await seedAccount(env.DB)).handle,
  name: `charge-card-${crypto.randomUUID().slice(0, 8)}`,
  version: "1.0.0",
});

const code = "import stripe\n";

const snippets: VersionDocument["snippets"] = [
  { label: "Install", code: "pip install temporalio\n" },
  { label: "workflows.py", code: "from temporalio import workflow\n" },
];

/**
 * Publishes the way publishing does: the document first, then the rows (ADR 0005). Any
 * document field can be replaced; the row takes the SDK and integrations from the document.
 */
const publish = async (
  address: Address,
  document: Partial<VersionDocument> = {},
): Promise<VersionDocument> => {
  const stored: VersionDocument = {
    code,
    facts,
    integrations: ["Stripe"],
    snippets,
    title: "Charge card",
    description,
    ...document,
  };
  await storage().writeVersionDocument(address, stored);
  await storage().createListing({
    ...address,
    title: stored.title,
    description,
    sdk: stored.facts.sdk,
  });
  return stored;
};

/** The published date the version row was stored with, as the version response answers it. */
const storedPublishedAt = async (address: Address): Promise<string> => {
  const version = await storage().findVersion(address);
  if (version === undefined) {
    throw new Error("The version was not published.");
  }
  return version.publishedAt.toISOString();
};

const versionPath = ({ handle, name, version }: Address) =>
  `/api/activities/${encodeURIComponent(handle)}/${encodeURIComponent(name)}/versions/${encodeURIComponent(version)}`;

const listingPath = ({ handle, name }: Address) =>
  `/api/activities/${encodeURIComponent(handle)}/${encodeURIComponent(name)}`;

/**
 * A connecting address no other read uses. Version reads are limited per client (ADR 0006), so
 * each read here brings its own address and never spends another test's budget.
 */
const freshAddress = () => {
  const [a = 0, b = 0, c = 0] = crypto.getRandomValues(new Uint8Array(3));
  return `10.${a}.${b}.${c}`;
};

const get = (path: string) =>
  exports.default.fetch(`http://localhost${path}`, {
    headers: { "CF-Connecting-IP": freshAddress() },
  });

/** A 404 Problem Details response that nothing may keep for good. */
const expectNotFound = async (response: Response) => {
  expect(response.status).toBe(404);
  expect(response.headers.get("Content-Type")).toBe(problemContentType);
  expect(await response.json()).toMatchObject({ status: 404 });
  const cacheControl = response.headers.get("Cache-Control") ?? "";
  expect(cacheControl).not.toContain("immutable");
  expect(cacheControl).not.toContain("max-age=31536000");
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("reading a published activity", () => {
  test("answers the version's address, title, SDK, facts, code, Implement snippets, integrations and published date", async () => {
    const address = await newAddress();
    await publish(address);

    const response = await get(versionPath(address));

    expect(response.status).toBe(200);
    expect(await response.json<VersionResponse>()).toEqual({
      address: `${address.handle}/${address.name}@1.0.0`,
      handle: address.handle,
      name: address.name,
      version: "1.0.0",
      title: "Charge card",
      sdk: "Python",
      facts,
      code,
      activityFileName: "activities.py",
      snippets,
      integrations: ["Stripe"],
      publishedAt: await storedPublishedAt(address),
    });
  });

  test("answers a published date that is an ISO 8601 timestamp", async () => {
    const address = await newAddress();
    await publish(address);

    const body = await (
      await get(versionPath(address))
    ).json<VersionResponse>();

    expect(new Date(body.publishedAt).toISOString()).toBe(body.publishedAt);
  });

  test("answers an empty integrations list when the version has none", async () => {
    const address = await newAddress();
    await publish(address, { integrations: [] });

    const body = await (
      await get(versionPath(address))
    ).json<VersionResponse>();

    expect(body.integrations).toEqual([]);
  });

  test("answers the published code byte for byte, with tabs, odd indentation and trailing whitespace", async () => {
    const address = await newAddress();
    const unusual =
      "import stripe\r\n\n\tdef  charge(request):  \n   \t  return stripe.Charge()\t\n  \n\n\n";
    await publish(address, { code: unusual });

    const body = await (
      await get(versionPath(address))
    ).json<VersionResponse>();

    expect(body.code).toBe(unusual);
  });

  test("answers unreadable input type, output type and run mode as stored", async () => {
    const address = await newAddress();
    const unreadable = { ...facts, input: null, output: null, runsAs: null };
    await publish(address, { facts: unreadable });

    const body = await (
      await get(versionPath(address))
    ).json<VersionResponse>();

    expect(body.facts).toEqual(unreadable);
    expect(body.facts).toMatchObject({
      input: null,
      output: null,
      runsAs: null,
    });
  });

  test("answers every detected fact: environment variables, types, how it runs and dependencies", async () => {
    const address = await newAddress();
    await publish(address);

    const body = await (
      await get(versionPath(address))
    ).json<VersionResponse>();

    expect(body.facts).toMatchObject({
      configurationRead: [{ name: "STRIPE_API_KEY", line: 9 }],
      input: "ChargeRequest",
      output: "ChargeResult",
      runsAs: "async",
      dependencies: [{ name: "stripe", line: 2 }],
    });
  });

  test.each([
    {
      sdk: "Python",
      activityFileName: "activities.py",
      files: ["workflows.py", "worker.py", "start.py"],
    },
    {
      sdk: "TypeScript",
      activityFileName: "activities.ts",
      files: ["workflows.ts", "worker.ts", "start.ts"],
    },
    {
      sdk: ".NET",
      activityFileName: "Activities.cs",
      files: ["ChargeCardWorkflow.cs", "Program.cs", "Starter.cs"],
    },
  ] as const)(
    "a $sdk version answers its own Implement file set",
    async ({ sdk, activityFileName, files }) => {
      const address = await newAddress();
      const sdkFacts = {
        ...facts,
        sdk,
        activity: {
          name: sdk === ".NET" ? "ChargeCard" : "chargeCard",
          line: 7,
        },
      };
      const generated = generateSnippets(sdkFacts, address);
      await publish(address, { facts: sdkFacts, snippets: generated });

      const body = await (
        await get(versionPath(address))
      ).json<VersionResponse>();

      expect(body.sdk).toBe(sdk);
      expect(body.activityFileName).toBe(activityFileName);
      expect(body.snippets).toEqual(generated);
      expect(body.snippets.map(({ label }) => label)).toEqual([
        "Install",
        ...files,
        "Run",
      ]);
    },
  );

  test("answers the listing with its one version as a one-item list", async () => {
    const address = await newAddress();
    await publish(address);

    const response = await get(listingPath(address));

    expect(response.status).toBe(200);
    expect(await response.json<ListingResponse>()).toEqual({
      handle: address.handle,
      name: address.name,
      removedBy: null,
      chips: [],
      versions: [
        {
          version: "1.0.0",
          publishedAt: await storedPublishedAt(address),
          whatChanged: null,
          basedOn: null,
          deprecation: null,
          description,
        },
      ],
    });
  });

  test("answers three versions newest first, each with its own description, note, base and deprecation", async () => {
    const address = await newAddress();
    await publish(address);
    const later = (
      version: string,
      fields: Partial<Parameters<typeof seedVersion>[1]>,
    ) =>
      seedVersion(env.DB, {
        ...address,
        version,
        title: "Charge card",
        sdk: "Python",
        ...fields,
      });
    await later("1.1.0", {
      description: "Charges a card and records the receipt.",
      whatChanged: "Records the receipt.",
      basedOn: "1.0.0",
      publishedAt: new Date("2026-11-02T08:30:00Z"),
    });
    await later("2.0.0", {
      description: "Charges a card or a saved wallet.",
      whatChanged: "Takes a saved wallet as well as a card.",
      basedOn: "1.1.0",
      publishedAt: new Date("2026-11-12T16:00:00Z"),
    });
    await seedDeprecation(env.DB, {
      ...address,
      version: "1.0.0",
      reason: "Double-charges on retry.",
      replacement: "2.0.0",
    });

    const response = await get(listingPath(address));

    expect(response.status).toBe(200);
    expect(await response.json<ListingResponse>()).toEqual({
      handle: address.handle,
      name: address.name,
      removedBy: null,
      chips: [],
      versions: [
        {
          version: "2.0.0",
          publishedAt: "2026-11-12T16:00:00.000Z",
          whatChanged: "Takes a saved wallet as well as a card.",
          basedOn: "1.1.0",
          deprecation: null,
          description: "Charges a card or a saved wallet.",
        },
        {
          version: "1.1.0",
          publishedAt: "2026-11-02T08:30:00.000Z",
          whatChanged: "Records the receipt.",
          basedOn: "1.0.0",
          deprecation: null,
          description: "Charges a card and records the receipt.",
        },
        {
          version: "1.0.0",
          publishedAt: await storedPublishedAt(address),
          whatChanged: null,
          basedOn: null,
          deprecation: {
            reason: "Double-charges on retry.",
            replacement: "2.0.0",
          },
          description,
        },
      ],
    });
  });

  test("never puts the description in the version response", async () => {
    const address = await newAddress();
    await publish(address);

    const body = await (await get(versionPath(address))).json<object>();

    expect(body).not.toHaveProperty("description");
  });

  test("never puts a deprecation or the versions list in the version response", async () => {
    const address = await newAddress();
    await publish(address);
    await seedDeprecation(env.DB, {
      ...address,
      reason: "Double-charges on retry.",
    });

    const body = await (await get(versionPath(address))).json<object>();

    expect(body).not.toHaveProperty("deprecation");
    expect(body).not.toHaveProperty("versions");
    expect(body).not.toHaveProperty("whatChanged");
    expect(body).not.toHaveProperty("basedOn");
  });
});

describe("cache rules", () => {
  test("the version's fields carry the long-cache header", async () => {
    const address = await newAddress();
    await publish(address);

    const response = await get(versionPath(address));

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe(longCache);
  });

  test("a repeated version read carries the long-cache header", async () => {
    const address = await newAddress();
    await publish(address);
    await get(versionPath(address));

    const response = await get(versionPath(address));

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe(longCache);
  });

  test("the listing and its versions list carry the short-cache header", async () => {
    const address = await newAddress();
    await publish(address);

    const response = await get(listingPath(address));

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe(shortCache);
  });
});

describe("a listing's chips", () => {
  test("the listing read answers the listing's chips in stored order", async () => {
    const address = await newAddress();
    await publish(address);
    await seedChips(env.DB, {
      ...address,
      chips: ["Stripe", "Approval", "Amazon SQS", "OpenAI"],
    });

    const response = await get(listingPath(address));

    expect(response.status).toBe(200);
    expect((await response.json<ListingResponse>()).chips).toEqual([
      "Stripe",
      "Approval",
      "Amazon SQS",
      "OpenAI",
    ]);
  });

  test("the listing read answers an empty chips list when the listing has none", async () => {
    const address = await newAddress();
    await publish(address);

    const response = await get(listingPath(address));

    expect(response.status).toBe(200);
    expect((await response.json<ListingResponse>()).chips).toEqual([]);
  });

  test("the listing read leaves out a chip name the shared list does not know", async () => {
    const address = await newAddress();
    await publish(address);
    await seedChips(env.DB, {
      ...address,
      chips: ["Blockchain", "Stripe", "Payments", "Saga"],
    });

    const response = await get(listingPath(address));

    expect((await response.json<ListingResponse>()).chips).toEqual([
      "Stripe",
      "Saga",
    ]);
  });

  test("the listing read answers each chip as the shared list writes it, once", async () => {
    const address = await newAddress();
    await publish(address);
    await seedChips(env.DB, {
      ...address,
      chips: ["stripe", " Saga ", "Stripe"],
    });

    const response = await get(listingPath(address));

    expect((await response.json<ListingResponse>()).chips).toEqual([
      "Stripe",
      "Saga",
    ]);
  });

  test("the listing read keeps the short-cache header when the listing has chips", async () => {
    const address = await newAddress();
    await publish(address);
    await seedChips(env.DB, { ...address, chips: ["Stripe", "Saga"] });

    const response = await get(listingPath(address));

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe(shortCache);
  });

  test("the version read carries no chips and keeps the long-cache header", async () => {
    const address = await newAddress();
    await publish(address, { integrations: ["Stripe"] });
    await seedChips(env.DB, { ...address, chips: ["Slack", "Saga"] });

    const response = await get(versionPath(address));

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe(longCache);
    const body = await response.json<VersionResponse>();
    expect(body).not.toHaveProperty("chips");
    expect(body.integrations).toEqual(["Stripe"]);
  });

  test("the listing read answers changed chips while the version read stays as published", async () => {
    const address = await newAddress();
    await publish(address, { integrations: ["Stripe"] });
    const before = await (await get(versionPath(address))).json();

    await seedChips(env.DB, { ...address, chips: ["Approval"] });

    expect(
      (await (await get(listingPath(address))).json<ListingResponse>()).chips,
    ).toEqual(["Approval"]);
    expect(await (await get(versionPath(address))).json()).toEqual(before);
  });

  test("a removed listing's read still answers 200 with its removal, short-cache header and chips", async () => {
    const address = await newAddress();
    await publish(address);
    await seedChips(env.DB, { ...address, chips: ["Stripe"] });
    await seedRemoval(env.DB, { ...address, removedBy: "publisher" });

    const response = await get(listingPath(address));

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe(shortCache);
    expect(await response.json<ListingResponse>()).toMatchObject({
      handle: address.handle,
      name: address.name,
      removedBy: "publisher",
      chips: ["Stripe"],
      versions: [{ version: "1.0.0", description }],
    });
  });
});

describe("an unknown address", () => {
  test("an unknown handle answers 404 for the version and the listing", async () => {
    const address = await newAddress();
    await publish(address);
    const unknown = { ...address, handle: `nobody-${address.handle}` };

    await expectNotFound(await get(versionPath(unknown)));
    await expectNotFound(await get(listingPath(unknown)));
  });

  test("an unknown name answers 404 for the version and the listing", async () => {
    const address = await newAddress();
    await publish(address);
    const unknown = { ...address, name: `${address.name}-other` };

    await expectNotFound(await get(versionPath(unknown)));
    await expectNotFound(await get(listingPath(unknown)));
  });

  test("an unknown version answers 404", async () => {
    const address = await newAddress();
    await publish(address);

    await expectNotFound(
      await get(versionPath({ ...address, version: "2.0.0" })),
    );
  });

  test("a 404 is not kept, so the address answers once it is published", async () => {
    const address = await newAddress();
    await expectNotFound(await get(versionPath(address)));

    await publish(address);

    const response = await get(versionPath(address));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe(longCache);
  });

  test("a document with no row is never served", async () => {
    const address = await newAddress();
    await storage().writeVersionDocument(address, {
      code: "import stripe\n",
      facts,
      integrations: ["Stripe"],
      snippets: [],
      title: "Charge card",
      description,
    });

    await expectNotFound(await get(versionPath(address)));
  });

  test("a row with no document answers 500, not the row alone", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const address = await newAddress();
    await storage().createListing({
      ...address,
      title: "Charge card",
      description,
      sdk: "Python",
    });

    const response = await get(versionPath(address));

    expect(response.status).toBe(500);
    expect(response.headers.get("Content-Type")).toBe(problemContentType);
    expect(response.headers.get("Cache-Control") ?? "").not.toContain(
      "immutable",
    );
  });
});

describe("a wrong-case address", () => {
  // Handles and names are lowercase and never lowercased for the caller (@durables/schemas),
  // so a wrong-case address is a different, unknown address.
  test("a wrong-case handle answers 404 for the version and the listing", async () => {
    const address = await newAddress();
    await publish(address);
    const upper = { ...address, handle: address.handle.toUpperCase() };

    await expectNotFound(await get(versionPath(upper)));
    await expectNotFound(await get(listingPath(upper)));
  });

  test("a wrong-case name answers 404 for the version and the listing", async () => {
    const address = await newAddress();
    await publish(address);
    const upper = { ...address, name: address.name.toUpperCase() };

    await expectNotFound(await get(versionPath(upper)));
    await expectNotFound(await get(listingPath(upper)));
  });
});

describe("a version's description changed after publishing", () => {
  test("the listing answers the new description and the version is unchanged", async () => {
    const address = await newAddress();
    await publish(address);
    const before = await (
      await get(versionPath(address))
    ).json<VersionResponse>();

    await seedDescription(env.DB, {
      ...address,
      description: "Charges a card and records the receipt.",
    });

    const listing = await get(listingPath(address));
    expect(
      (await listing.json<ListingResponse>()).versions[0]?.description,
    ).toBe("Charges a card and records the receipt.");
    const version = await get(versionPath(address));
    expect(version.status).toBe(200);
    expect(await version.json<VersionResponse>()).toEqual(before);
  });

  test("the version still matches what is stored once the description changes", async () => {
    const address = await newAddress();
    await publish(address);
    await seedDescription(env.DB, {
      ...address,
      description: "Charges a card and records the receipt.",
    });

    // Read for the first time after the change, so the answer comes from storage, not a
    // kept response.
    const response = await get(versionPath(address));

    expect(await response.json<VersionResponse>()).toEqual({
      address: `${address.handle}/${address.name}@1.0.0`,
      handle: address.handle,
      name: address.name,
      version: "1.0.0",
      title: "Charge card",
      sdk: "Python",
      facts,
      code,
      activityFileName: "activities.py",
      snippets,
      integrations: ["Stripe"],
      publishedAt: await storedPublishedAt(address),
    });
  });
});

describe("read-only", () => {
  test.each(["POST", "PUT", "PATCH", "DELETE"])(
    "a %s to a version answers 404",
    async (method) => {
      const address = await newAddress();
      await publish(address);

      const response = await exports.default.fetch(
        `http://localhost${versionPath(address)}`,
        { method, headers: { "Sec-Fetch-Site": "same-origin" } },
      );

      expect(response.status).toBe(404);
    },
  );
});
