#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const referencePath = path.resolve(__dirname, "..", "discord_bot_api_reference.json");

function loadReference() {
  if (!fs.existsSync(referencePath)) {
    throw new Error(
      `Missing API reference file at ${referencePath}. Commands list/show/call require discord_bot_api_reference.json.`
    );
  }

  return JSON.parse(fs.readFileSync(referencePath, "utf8"));
}

function printHelp() {
  console.log(`Discord Bot API CLI

Usage:
  discord-cli list [query]
  discord-cli show <endpoint-id>
  discord-cli call <endpoint-id> [options]

Commands:
  list [query]              List endpoints, optionally filtered by text
  show <endpoint-id>        Show endpoint metadata
  call <endpoint-id>        Execute an endpoint request

Call options:
  --param key=value         Replace a path parameter like channel.id
  --query key=value         Add a query string parameter
  --body key=value          Add a JSON body field
  --body-json <json>        Provide the full JSON request body
  --token <token>           Override DISCORD_BOT_TOKEN
  --reason <text>           Set X-Audit-Log-Reason header
  --raw                     Print the raw response body

Examples:
  discord-cli list message
  discord-cli show message-get-channels-channel-id-messages
  discord-cli call message-get-channels-channel-id-messages --param channel.id=123 --query limit=10
  discord-cli call message-post-channels-channel-id-messages --param channel.id=123 --body content=hello
`);
}

function slugify(value) {
  return value
    .toLowerCase()
    .replace(/\{([^}]+)\}/g, "$1")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function parseValue(value) {
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  if (value === "null") {
    return null;
  }
  if (/^-?\d+$/.test(value)) {
    return Number.parseInt(value, 10);
  }
  if (/^-?\d+\.\d+$/.test(value)) {
    return Number.parseFloat(value);
  }
  if (
    (value.startsWith("{") && value.endsWith("}")) ||
    (value.startsWith("[") && value.endsWith("]"))
  ) {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
}

function setDeep(target, dottedKey, value) {
  const keys = dottedKey.split(".");
  let cursor = target;

  for (const key of keys.slice(0, -1)) {
    if (
      !Object.prototype.hasOwnProperty.call(cursor, key) ||
      typeof cursor[key] !== "object" ||
      cursor[key] === null ||
      Array.isArray(cursor[key])
    ) {
      cursor[key] = {};
    }
    cursor = cursor[key];
  }

  cursor[keys[keys.length - 1]] = value;
}

function buildIndex() {
  const reference = loadReference();
  const endpoints = [];
  const usedIds = new Map();

  for (const category of reference.categories) {
    for (const endpoint of category.endpoints) {
      const baseId = slugify(`${category.id}-${endpoint.method}-${endpoint.path}`);
      const duplicateCount = usedIds.get(baseId) ?? 0;
      usedIds.set(baseId, duplicateCount + 1);

      const id = duplicateCount === 0 ? baseId : `${baseId}-${duplicateCount + 1}`;
      const searchText = [
        category.id,
        category.name,
        endpoint.name,
        endpoint.description,
        endpoint.method,
        endpoint.path,
        ...(endpoint.triggers ?? []),
        ...(endpoint.permissions ?? [])
      ]
        .join(" ")
        .toLowerCase();

      endpoints.push({
        ...endpoint,
        id,
        categoryId: category.id,
        categoryName: category.name,
        searchText
      });
    }
  }

  return endpoints;
}

let cachedEndpoints;
let cachedEndpointMap;

function getEndpointStore() {
  if (!cachedEndpoints || !cachedEndpointMap) {
    cachedEndpoints = buildIndex();
    cachedEndpointMap = new Map(cachedEndpoints.map((endpoint) => [endpoint.id, endpoint]));
  }

  return {
    endpoints: cachedEndpoints,
    endpointMap: cachedEndpointMap
  };
}

function findEndpoint(input) {
  if (!input) {
    return null;
  }

  const { endpoints, endpointMap } = getEndpointStore();

  if (endpointMap.has(input)) {
    return endpointMap.get(input);
  }

  const lowered = input.toLowerCase();
  const exactName = endpoints.find((endpoint) => endpoint.name.toLowerCase() === lowered);
  if (exactName) {
    return exactName;
  }

  const matches = endpoints.filter((endpoint) => endpoint.searchText.includes(lowered));
  if (matches.length === 1) {
    return matches[0];
  }

  return null;
}

function parseArgs(argv) {
  const positionals = [];
  const options = {
    param: {},
    query: {},
    body: {},
    raw: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (!arg.startsWith("--")) {
      positionals.push(arg);
      continue;
    }

    if (arg === "--help" || arg === "-h") {
      positionals.push(arg);
      continue;
    }

    if (arg === "--raw") {
      options.raw = true;
      continue;
    }

    const value = argv[index + 1];
    if (value == null) {
      throw new Error(`Missing value for ${arg}`);
    }

    index += 1;
    const key = arg.slice(2);

    if (key === "body-json") {
      options.bodyJson = JSON.parse(value);
      continue;
    }

    if (key === "token" || key === "reason") {
      options[key] = value;
      continue;
    }

    if (key === "param" || key === "query" || key === "body") {
      const equalIndex = value.indexOf("=");
      if (equalIndex === -1) {
        throw new Error(`Expected key=value for ${arg}, received "${value}"`);
      }

      const pairKey = value.slice(0, equalIndex);
      const pairValue = value.slice(equalIndex + 1);
      setDeep(options[key], pairKey, parseValue(pairValue));
      continue;
    }

    throw new Error(`Unknown option: ${arg}`);
  }

  return { positionals, options };
}

function replacePathParams(pathTemplate, params) {
  const missing = [];
  const resolved = pathTemplate.replace(/\{([^}]+)\}/g, (_, token) => {
    let value = params;
    for (const part of token.split(".")) {
      if (
        typeof value !== "object" ||
        value === null ||
        !Object.prototype.hasOwnProperty.call(value, part)
      ) {
        missing.push(token);
        return `{${token}}`;
      }
      value = value[part];
    }

    if (value == null || value === "") {
      missing.push(token);
      return `{${token}}`;
    }

    return encodeURIComponent(String(value));
  });

  return { resolved, missing };
}

function flattenParams(params, prefix = "") {
  const flattened = {};

  for (const [key, value] of Object.entries(params)) {
    const dottedKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      Object.assign(flattened, flattenParams(value, dottedKey));
    } else {
      flattened[dottedKey] = value;
    }
  }

  return flattened;
}

function listEndpoints(query) {
  const { endpoints } = getEndpointStore();
  const lowered = query ? query.toLowerCase() : null;
  const matches = endpoints.filter((endpoint) => !lowered || endpoint.searchText.includes(lowered));

  if (matches.length === 0) {
    console.log("No endpoints matched.");
    return 0;
  }

  for (const endpoint of matches) {
    console.log(endpoint.id);
    console.log(`  ${endpoint.method} ${endpoint.path}`);
    console.log(`  ${endpoint.categoryId}: ${endpoint.name}`);
  }

  return 0;
}

function showEndpoint(endpointId) {
  const endpoint = findEndpoint(endpointId);
  if (!endpoint) {
    console.error(`Endpoint not found: ${endpointId}`);
    return 1;
  }

  console.log(
    JSON.stringify(
      {
        id: endpoint.id,
        category: {
          id: endpoint.categoryId,
          name: endpoint.categoryName
        },
        name: endpoint.name,
        method: endpoint.method,
        path: endpoint.path,
        description: endpoint.description,
        permissions: endpoint.permissions ?? [],
        triggers: endpoint.triggers ?? [],
        discordjs_method: endpoint.discordjs_method ?? null
      },
      null,
      2
    )
  );

  return 0;
}

async function callEndpoint(endpointId, options) {
  const endpoint = findEndpoint(endpointId);
  if (!endpoint) {
    console.error(`Endpoint not found: ${endpointId}`);
    return 1;
  }

  const token = options.token ?? process.env.DISCORD_BOT_TOKEN;
  if (!token) {
    console.error("Missing bot token. Set DISCORD_BOT_TOKEN or pass --token.");
    return 1;
  }

  const { resolved, missing } = replacePathParams(endpoint.path, options.param);
  if (missing.length > 0) {
    console.error(`Missing path params: ${missing.join(", ")}`);
    return 1;
  }

  const url = new URL(`${baseUrl}${resolved}`);
  for (const [key, value] of Object.entries(flattenParams(options.query))) {
    url.searchParams.set(
      key,
      typeof value === "object" && value !== null ? JSON.stringify(value) : String(value)
    );
  }

  const headers = {
    Authorization: `Bot ${token}`,
    "User-Agent": "discord-cli-wrapper/0.1"
  };

  if (options.reason) {
    headers["X-Audit-Log-Reason"] = options.reason;
  }

  let body;
  if (options.bodyJson !== undefined) {
    body = options.bodyJson;
  } else if (Object.keys(options.body).length > 0) {
    body = options.body;
  }

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let response;
  try {
    response = await fetch(url, {
      method: endpoint.method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch (error) {
    console.error(`Request failed: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }

  const rawText = await response.text();

  if (options.raw) {
    process.stdout.write(rawText);
    if (rawText && !rawText.endsWith("\n")) {
      process.stdout.write("\n");
    }
    return response.ok ? 0 : 1;
  }

  let parsedResponse = rawText;
  if (rawText) {
    try {
      parsedResponse = JSON.parse(rawText);
    } catch {
      parsedResponse = rawText;
    }
  } else {
    parsedResponse = null;
  }

  console.log(
    JSON.stringify(
      {
        ok: response.ok,
        status: response.status,
        statusText: response.statusText,
        endpoint: {
          id: endpoint.id,
          method: endpoint.method,
          path: endpoint.path
        },
        request: {
          url: url.toString()
        },
        response: parsedResponse
      },
      null,
      2
    )
  );

  return response.ok ? 0 : 1;
}

async function main(argv = process.argv.slice(2)) {
  let parsed;
  try {
    parsed = parseArgs(argv);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }

  const { positionals, options } = parsed;
  if (positionals.length === 0 || ["help", "--help", "-h"].includes(positionals[0])) {
    printHelp();
    return 0;
  }

  const [command, ...rest] = positionals;

  if (command === "list") {
    return listEndpoints(rest.join(" ").trim());
  }

  if (command === "show") {
    return showEndpoint(rest.join(" ").trim());
  }

  if (command === "call") {
    if (!rest[0]) {
      console.error("call requires <endpoint-id>");
      return 1;
    }
    return callEndpoint(rest[0], options);
  }

  console.error(`Unknown command: ${command}`);
  printHelp();
  return 1;
}

try {
  const code = await main();
  process.exit(code);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
