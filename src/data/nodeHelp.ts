export interface NodeHelpPortDoc {
  name: string;
  type?: string;
  description: string;
}

export interface NodeHelpExample {
  title: string;
  code: string;
}

export interface NodeHelpResource {
  label: string;
  detail: string;
}

export interface NodeHelpEntry {
  summary: string;
  details?: string[];
  inputs?: NodeHelpPortDoc[];
  outputs?: NodeHelpPortDoc[];
  tips?: string[];
  example?: NodeHelpExample;
  sampleInput?: string;
  sampleOutput?: string;
  troubleshooting?: string[];
  resources?: NodeHelpResource[];
}

export const NODE_HELP_DOCS: Record<string, NodeHelpEntry> = {
  // ======================== COMMON ========================
  inject: {
    summary:
      'Injects a message into a flow manually, once after deploy, or on a repeating interval.',
    details: [
      'Click the fire button on the left side of the node header to trigger immediately.',
      'Supports payload types: timestamp (date), string, number, boolean, JSON, flow/global context, or env var.',
    ],
    outputs: [
      { name: 'payload', type: 'any', description: 'Configured value or current Unix timestamp (ms).' },
      { name: 'topic', type: 'string', description: 'Optional topic string attached to the message.' },
    ],
    tips: [
      'Set Repeat (seconds) to run automatically without clicking fire.',
      'Use JSON payload type to pass structured test objects into downstream nodes.',
    ],
    example: {
      title: 'Sample JSON payload',
      code: '{ "sensor": "temp-1", "value": 24.6, "unit": "C" }',
    },
  },
  debug: {
    summary:
      'Displays selected message properties or the full message object in the Debug sidebar.',
    details: [
      'Toggle the green button on the node to mute or resume output without deleting the wire.',
      'Enable "Show value in node status" to preview the latest value right underneath the node.',
    ],
    inputs: [
      { name: 'payload / msg', type: 'any', description: 'Incoming message property (default: msg.payload) or complete msg object.' },
    ],
    tips: [
      'Switch Output to "complete msg object" when inspecting headers, topic, or msg.error.',
      'Click any debug entry timestamp/node name in the Debug tab to jump straight back to this node.',
    ],
  },
  complete: {
    summary: 'Triggered whenever a watched node on the same flow tab finishes handling a message.',
    outputs: [
      { name: 'msg', type: 'object', description: 'Copy of the message that completed processing.' },
    ],
    tips: [
      'Leave the watched scope empty to monitor all nodes, or select specific nodes to narrow triggers.',
    ],
  },
  catch: {
    summary: 'Catches runtime errors thrown by nodes on the same tab for safe recovery or alerting.',
    outputs: [
      { name: 'error', type: 'object', description: 'Contains error message and source node metadata (id, type, name).' },
      { name: 'msg', type: 'object', description: 'Original message that caused the error.' },
    ],
    tips: [
      'Enable "Catch only uncaught errors" to avoid catching errors already handled by another catch node.',
    ],
    example: {
      title: 'Read error details in Function',
      code: 'node.warn(msg.error.message);\nreturn msg;',
    },
  },
  status: {
    summary: 'Reports status badge updates emitted by nodes on the same flow tab.',
    outputs: [
      { name: 'status', type: 'object', description: 'Status object with text, fill, and shape properties.' },
      { name: 'source', type: 'object', description: 'Metadata of the node that updated its status.' },
    ],
    tips: ['Useful for monitoring connection states or logging node.status() calls.'],
  },
  'link in': {
    summary: 'Receives messages sent from any connected link out or link call node across flow tabs.',
    outputs: [
      { name: 'msg', type: 'object', description: 'Unmodified message forwarded from the linked sender.' },
    ],
    tips: ['Give link in nodes clear names so they are easy to pick in link out / link call lists.'],
  },
  'link out': {
    summary: 'Creates virtual wires across tabs or returns a result to a calling link call node.',
    inputs: [
      { name: 'msg', type: 'object', description: 'Message routed to target link in nodes or returned to caller.' },
    ],
    tips: [
      'Use "link" mode for one-way cross-tab routing.',
      'Use "return" mode at the end of a shared subroutine called by link call.',
    ],
  },
  'link call': {
    summary: 'Calls a link in subroutine and waits for a matching link out node in return mode.',
    inputs: [{ name: 'msg', type: 'object', description: 'Input message passed to the subroutine.' }],
    outputs: [{ name: 'msg', type: 'object', description: 'Returned message from the subroutine.' }],
    tips: ['Adjust Timeout (seconds) if the called subflow performs slow async work.'],
  },
  comment: {
    summary: 'Places a plain, customizable text note rectangle directly on the canvas to document your flow.',
    details: [
      'Does not process or forward messages; purely for notes and visual labeling.',
      'Customize Text, Background Color, and Text Color in the right sidebar or editor drawer (with a Reset button to return to default).',
      'When Text Color is blank, text automatically switches between dark and light for readable contrast.',
    ],
    tips: ['Use Background Color hex codes like #fde68a (yellow note) or #1e293b (dark slate note).'],
  },
  junction: {
    summary: 'A compact routing point used to keep complex wire layouts neat and readable.',
    inputs: [{ name: 'msg', type: 'object', description: 'Any incoming message.' }],
    outputs: [{ name: 'msg', type: 'object', description: 'Exact copy forwarded immediately.' }],
    tips: ['Use Junction nodes to fan one output out cleanly to multiple branches without overlapping wires.'],
  },

  // ======================== FUNCTION ========================
  function: {
    summary: 'Runs sandboxed JavaScript against each incoming msg to transform, filter, or route data.',
    details: [
      'Return a msg object to send it downstream, null to stop the message, or an array of msgs for multiple outputs.',
      'Built-in helpers: node.warn(), node.error(), node.status(), node.send(), context, flow, global, env.',
    ],
    inputs: [{ name: 'msg', type: 'object', description: 'Incoming message object (msg.payload, msg.topic, etc.).' }],
    outputs: [{ name: 'msg', type: 'object | array | null', description: 'Modified message(s), one slot per configured output port.' }],
    tips: [
      'Use flow.get/set and global.get/set to share state across nodes or tabs.',
      'Set Outputs > 1 and return [msg1, msg2] to branch messages programmatically.',
    ],
    example: {
      title: 'Transform payload & set status',
      code: 'msg.payload = {\n  celsius: Number(msg.payload),\n  fahrenheit: (Number(msg.payload) * 9) / 5 + 32,\n};\nnode.status({ fill: "green", text: `${msg.payload.fahrenheit.toFixed(1)}°F` });\nreturn msg;',
    },
  },
  powershell: {
    summary: 'Runs PowerShell code locally on the host machine and sends stdout, stderr, and exitCode into the flow.',
    details: [
      'Requires PowerShell 7 (pwsh) or Windows PowerShell (powershell.exe) installed on the server running NodeSyntaX.',
      'The incoming message is passed over stdin as UTF-8 JSON and pre-loaded into $msg, $payload, and $topic.',
      'Scripts run non-interactively via -EncodedCommand with shell disabled, a configurable timeout, and a 2 MB output cap.',
    ],
    inputs: [{ name: 'msg', type: 'object', description: 'Incoming message exposed in PowerShell as $msg, $payload, and $topic.' }],
    outputs: [
      { name: 'payload', type: 'object | string', description: 'Script stdout (auto-parsed JSON or plain UTF-8 text).' },
      { name: 'stderr', type: 'string', description: 'Standard error text emitted by the script.' },
      { name: 'exitCode / rc', type: 'number / object', description: 'Process exit code (0 on success) and Node-RED rc object.' },
    ],
    tips: [
      'Use ConvertTo-Json -Depth 4 to return structured objects directly into msg.payload.',
      'Use only on trusted local or self-hosted machines, since scripts execute with the host user permissions.',
    ],
    example: {
      title: 'Return structured object as JSON',
      code: '[PSCustomObject]@{\n  received = $payload\n  topic    = $msg.topic\n  host     = [Environment]::MachineName\n} | ConvertTo-Json -Depth 4',
    },
  },
  script: {
    summary: 'Runs Python, PowerShell, JavaScript, Bash, Java, C#, C, C++, Go, Rust, Ruby, or PHP inside a flow node.',
    details: [
      'Uses the runtimes installed on the server/machine running NodeSyntaX (Python 3, Node.js, Bash, gcc, and g++ are available in this Linux environment; PowerShell, Java, C#, Go, Rust, Ruby, and PHP run locally when installed).',
      'Incoming messages are passed via UTF-8 stdin as JSON. Python, PowerShell, JavaScript, Ruby, and PHP pre-load msg, payload, and topic variables automatically; Bash also exposes $MSG_JSON.',
      'Compiled languages (C, C++, Java, C#, Rust) compile in an isolated temporary directory that is cleaned up after every run.',
      'Use "Load example" above the code editor to insert a starter snippet for the selected language.',
    ],
    inputs: [{ name: 'msg', type: 'object', description: 'Serialized as JSON over stdin to your script.' }],
    outputs: [
      { name: 'payload', type: 'object | string', description: 'Script stdout (auto-parsed JSON or plain text).' },
      { name: 'stdout / stderr', type: 'string', description: 'Raw trimmed stdout and stderr streams.' },
      { name: 'exitCode / rc', type: 'number / object', description: 'Process exit code (0 on success).' },
      { name: 'language', type: 'string', description: 'Selected language identifier.' },
    ],
    tips: [
      'Only use on trusted local or self-hosted setups, since scripts execute on the host machine.',
      'Missing runtimes cleanly report "<exe> not found" instead of crashing the flow server.',
    ],
  },
  switch: {
    summary: 'Routes incoming messages to different outputs based on ordered property comparison rules.',
    details: [
      'Each rule corresponds to one output port in order from top to bottom (OUT 1, OUT 2, ...).',
      'Supports ==, !=, <, <=, >, >=, between, contains, regex, true/false, null, empty, type check, and else.',
    ],
    inputs: [{ name: 'msg', type: 'object', description: 'Message whose configured property is evaluated.' }],
    outputs: [{ name: '1..N', type: 'object', description: 'Original message routed to matching rule output(s).' }],
    tips: [
      'Add an "else" rule at the bottom to catch unmatched messages cleanly.',
      'Disable "Stop after first match" if a message should trigger multiple matching branches.',
    ],
    example: {
      title: 'Inline rule shorthand',
      code: 'prop: payload\nR1: > 4\nR2: else',
    },
  },
  change: {
    summary: 'Modifies messages by setting, changing (search/replace), deleting, or moving properties.',
    details: [
      'Rules run sequentially from top to bottom on each incoming message.',
      'Works on msg., flow., and global. scopes.',
    ],
    inputs: [{ name: 'msg', type: 'object', description: 'Incoming message to modify.' }],
    outputs: [{ name: 'msg', type: 'object', description: 'Updated message after all rules run.' }],
    tips: [
      'Use "set" with flow./global. target to cache values without writing a Function node.',
      'Use "move" to rename a property cleanly (copies value and deletes source).',
    ],
  },
  range: {
    summary: 'Maps a numeric msg.payload from an input range to a proportional output range.',
    inputs: [{ name: 'payload', type: 'number', description: 'Numeric value to rescale.' }],
    outputs: [{ name: 'payload', type: 'number', description: 'Mapped numeric value.' }],
    tips: [
      'Choose "Scale and limit" to clamp out-of-range inputs to the target min/max.',
      'Enable "Round result" to emit whole integers (great for percentages or PWM).',
    ],
    example: {
      title: 'Map ADC 0–1023 to 0–100%',
      code: 'Input: 0 → 1023\nTarget: 0 → 100\nAction: Scale and limit',
    },
  },
  template: {
    summary: 'Generates formatted text, HTML, SQL, or JSON using Mustache placeholders.',
    details: [
      'Insert message values with {{payload}}, nested fields with {{payload.name}}, or unescaped text with {{{payload}}}.',
    ],
    inputs: [{ name: 'msg', type: 'object', description: 'Provides template context properties.' }],
    outputs: [{ name: 'payload / field', type: 'string | object', description: 'Rendered string (or parsed JSON if output format is JSON).' }],
    tips: ['Set Output format to "Parsed JSON" when building dynamic API request bodies.'],
    example: {
      title: 'Mustache greeting template',
      code: 'Hello {{payload.name}}, temperature is {{payload.temp}}°C.',
    },
  },
  delay: {
    summary: 'Delays each message for a fixed duration or rate-limits bursts per second/minute/hour.',
    inputs: [{ name: 'msg', type: 'object', description: 'Incoming message to pause or throttle.' }],
    outputs: [{ name: 'msg', type: 'object', description: 'Forwarded message after delay or rate window.' }],
    tips: [
      'Switch mode to "Rate limit" to smooth rapid sensor updates or API calls.',
      'Enable "Drop intermediate messages" to keep only the latest reading.',
    ],
  },
  trigger: {
    summary: 'Sends an initial message, waits a set duration, and then sends a second follow-up message.',
    inputs: [{ name: 'msg', type: 'object', description: 'Triggers the timer (or resets it if configured).' }],
    outputs: [{ name: 'payload', type: 'any', description: 'First payload immediately, then follow-up payload after timeout.' }],
    tips: [
      'Great for watchdog alerts: reset timer on every heartbeat; send "Offline" if none arrives.',
      'Send msg.reset = true to cancel a pending second message.',
    ],
  },
  rbe: {
    summary: 'Report by Exception (Filter) blocks duplicate messages unless the value actually changes.',
    inputs: [{ name: 'payload', type: 'any', description: 'Value compared against the last forwarded value.' }],
    outputs: [{ name: 'msg', type: 'object', description: 'Forwarded only when change condition passes.' }],
    tips: [
      'Use deadband modes to ignore tiny numeric jitter (e.g., ignore changes smaller than 0.5).',
    ],
  },

  // ======================== NETWORK ========================
  'http in': {
    summary: 'Creates a live HTTP endpoint hosted under /http/<your-path> on this server.',
    details: [
      'Define your own Method, URL path, and optional default response headers.',
      'Must be paired with an http response node downstream so the client receives a reply.',
      'Query strings populate msg.req.query and JSON/form bodies populate msg.payload.',
    ],
    outputs: [
      { name: 'payload', type: 'object | string', description: 'Parsed request body or query params.' },
      { name: 'req / res', type: 'object', description: 'Request metadata and response handle.' },
    ],
    tips: ['Test active endpoints quickly inside the Traffic tab under "HTTP Endpoints".'],
    example: {
      title: 'Endpoint URL mapping',
      code: 'Method: GET, URL: /webhook\nLive URL: /http/webhook?name=Dev',
    },
  },
  'http response': {
    summary: 'Sends a reply back to the caller of an upstream http in node.',
    inputs: [
      { name: 'payload', type: 'any', description: 'Response body (objects serialize to JSON; Buffers send as binary).' },
      { name: 'statusCode', type: 'number', description: 'Optional HTTP status override (default: 200).' },
      { name: 'headers', type: 'object', description: 'Optional response headers map merged with node headers.' },
    ],
    tips: ['Set Content-Type override if returning custom MIME types like text/csv or application/xml.'],
  },
  'http request': {
    summary: 'Calls a user-specified external HTTP/HTTPS API and outputs the response.',
    details: [
      'Supports custom headers, optional Bearer Token auth, configurable timeout (ms), and JSON/UTF-8/binary return formats.',
      'Private, loopback, and cloud metadata hosts are blocked.',
    ],
    inputs: [
      { name: 'url', type: 'string', description: 'Dynamic URL override when the node URL field is empty.' },
      { name: 'method', type: 'string', description: 'HTTP verb used when Method is set to "set by msg.method".' },
      { name: 'payload', type: 'any', description: 'Request body sent for POST, PUT, or PATCH requests.' },
      { name: 'headers', type: 'object', description: 'Optional custom HTTP headers merged with node headers.' },
    ],
    outputs: [
      { name: 'payload', type: 'object | string | Buffer', description: 'Response body in your selected format.' },
      { name: 'statusCode', type: 'number', description: 'HTTP status code returned by the server.' },
      { name: 'headers', type: 'object', description: 'Response headers returned by the server.' },
    ],
    tips: ['Use Return: "a binary Buffer" for files/images, or "a parsed JSON object" for REST APIs.'],
  },
  'mqtt in': {
    summary: 'Connects to your configured external MQTT broker and subscribes to a topic.',
    details: [
      'Requires a user-defined Broker URL (mqtt://, mqtts://, ws://, wss://, or tcp://) and Topic.',
      'Supports optional Port override, Client ID, Username/Password, QoS (0/1/2), Keep Alive, and Clean session.',
      'Supports standard MQTT wildcards: + (single level) and # (multi-level).',
    ],
    outputs: [
      { name: 'payload', type: 'any', description: 'Decoded payload (auto-detect, UTF-8 string, or parsed JSON).' },
      { name: 'topic', type: 'string', description: 'Exact topic name the message arrived on.' },
      { name: 'qos / retain', type: 'number / boolean', description: 'MQTT packet metadata.' },
    ],
    tips: ['Private, loopback, and cloud metadata broker hosts are blocked.'],
    example: {
      title: 'Example broker & wildcard topic',
      code: 'Broker: mqtt://broker.hivemq.com:1883\nTopic:  sensors/+/temp  or  sensors/#',
    },
  },
  'mqtt out': {
    summary: 'Connects to your configured external MQTT broker and publishes incoming messages.',
    details: [
      'Requires a user-defined Broker URL (mqtt://, mqtts://, ws://, wss://, or tcp://).',
      'Supports optional Port override, Client ID, Username/Password, QoS (0/1/2), Retain, Keep Alive, and Clean session.',
    ],
    inputs: [
      { name: 'payload', type: 'any', description: 'Data published to the broker (objects are JSON-encoded).' },
      { name: 'topic', type: 'string', description: 'Target topic (used when node Topic field is empty).' },
      { name: 'qos / retain', type: 'number / boolean', description: 'Optional per-message QoS and Retain overrides.' },
    ],
    tips: ['Private, loopback, and cloud metadata broker hosts are blocked.'],
  },
  'websocket in': {
    summary: 'Receives messages from an external WebSocket URL or a custom server path you define.',
    details: [
      'Client mode connects to any public ws:// or wss:// URL with optional subprotocols.',
      'Server mode listens on your custom path (e.g. /ws/custom) hosted on this server.',
    ],
    outputs: [
      { name: 'payload', type: 'any', description: 'Received text or parsed JSON payload (or full msg when enabled).' },
      { name: 'topic', type: 'string', description: 'Source WebSocket URL or server path.' },
    ],
    tips: ['Server paths cannot overwrite /ws, /api/*, or /http/*.'],
  },
  'websocket out': {
    summary: 'Sends messages to an external WebSocket URL or broadcasts on a custom server path.',
    details: [
      'Client mode connects to any public ws:// or wss:// URL with optional subprotocols.',
      'Server mode broadcasts to all clients connected to your custom path on this server.',
    ],
    inputs: [{ name: 'payload', type: 'any', description: 'Data serialized and sent (or full msg when enabled).' }],
    tips: ['Enable "Send entire msg object as JSON" to forward custom message properties alongside payload.'],
  },

  // ======================== SEQUENCE ========================
  split: {
    summary: 'Splits a string, array, or object into a sequence of individual messages.',
    details: [
      'Attaches msg.parts metadata so a downstream join node can reassemble the sequence later.',
    ],
    inputs: [{ name: 'payload', type: 'string | array | object', description: 'Collection to split.' }],
    outputs: [{ name: 'payload', type: 'any', description: 'One message emitted per item, line, or object key.' }],
    tips: ['For comma-separated text like "5,3,9,1", set Separator to ",".'],
    example: {
      title: 'Split CSV string',
      code: 'Input:  "5,3,9,1"  (sep: ,)\nOutput: "5", "3", "9", "1"',
    },
  },
  join: {
    summary: 'Combines a sequence of messages back into a single string, array, object, or merged map.',
    inputs: [
      { name: 'payload', type: 'any', description: 'Individual message part.' },
      { name: 'parts', type: 'object', description: 'Optional metadata emitted by split/batch nodes.' },
    ],
    outputs: [{ name: 'payload', type: 'string | array | object', description: 'Combined result once count or timeout triggers.' }],
    tips: ['In manual mode, specify "After a number of message parts" when joining non-split streams.'],
  },
  sort: {
    summary: 'Sorts an array in msg.payload or reorders a message sequence.',
    inputs: [{ name: 'payload', type: 'array | any', description: 'Array or sequenced message to sort.' }],
    outputs: [{ name: 'payload', type: 'array | any', description: 'Sorted result.' }],
    tips: ['Choose Ascending or Descending order and optionally target a nested property.'],
  },
  batch: {
    summary: 'Groups incoming messages into fixed-size or time-windowed sequences with msg.parts.',
    inputs: [{ name: 'msg', type: 'object', description: 'Stream message to group.' }],
    outputs: [{ name: 'msg', type: 'object', description: 'Grouped message with updated msg.parts.' }],
    tips: ['Pair batch with join to collect metrics over a fixed count or interval.'],
  },

  // ======================== PARSER ========================
  json: {
    summary: 'Converts between JSON strings and JavaScript objects.',
    inputs: [{ name: 'payload', type: 'string | object', description: 'JSON string or JS object.' }],
    outputs: [{ name: 'payload', type: 'object | string', description: 'Parsed object or serialized JSON string.' }],
    tips: ['Leave Action on "Convert automatically" to toggle string ↔ object seamlessly.'],
  },
  csv: {
    summary: 'Converts between CSV text and arrays of objects or rows.',
    inputs: [{ name: 'payload', type: 'string | array', description: 'CSV text or array of records.' }],
    outputs: [{ name: 'payload', type: 'array | string', description: 'Parsed rows or formatted CSV text.' }],
    tips: ['Specify column names or enable "First row contains column names" to produce key/value objects.'],
  },
  yaml: {
    summary: 'Converts between YAML strings and JavaScript objects.',
    inputs: [{ name: 'payload', type: 'string | object', description: 'YAML text or JS object.' }],
    outputs: [{ name: 'payload', type: 'object | string', description: 'Parsed object or YAML document.' }],
    sampleInput: 'return { payload: "sensor: temp-01\\nvalue: 24.5" };',
    tips: ['Strings are parsed into JS objects; objects are serialized back into YAML automatically.'],
  },
  xml: {
    summary: 'Converts between XML markup and JavaScript objects.',
    inputs: [{ name: 'payload', type: 'string | object', description: 'XML string or JS object.' }],
    outputs: [{ name: 'payload', type: 'object | string', description: 'Parsed object or serialized XML.' }],
    sampleInput: 'return { payload: "<reading><temp>24.5</temp></reading>" };',
    tips: ['Verify XML tags are properly closed before passing strings in to avoid parse errors.'],
  },

  // ======================== STORAGE ========================
  file: {
    summary: 'Writes, appends, or deletes a file anywhere on disk (or relative to NodeSyntaX/data/).',
    details: [
      'Accepts full PC paths (Windows C:\\... or Linux/macOS /...), home paths (~/...), or relative paths (resolved inside NodeSyntaX/data/).',
      'Surrounding quotes from Windows "Copy as path" are stripped automatically.',
      'Supports dynamic typed paths (msg., flow., global., env.) and inline placeholders like {{msg.topic}}, {{date}}, and {{timestamp}}.',
    ],
    inputs: [
      { name: 'payload', type: 'string | object', description: 'Content written or appended to the file.' },
      { name: 'filename', type: 'string', description: 'Dynamic path override when the node Filename field is blank.' },
    ],
    outputs: [
      { name: 'payload', type: 'string | object', description: 'Original payload passed downstream after write completes.' },
      { name: 'filename', type: 'string', description: 'Resolved absolute path that was written or deleted.' },
    ],
    sampleInput: `// Option 1: Set path dynamically via msg.filename
return {
  filename: "logs/{{date}}-sensor.csv",
  payload: "10:00,24.6,OK"
};`,
    sampleOutput: `{
  "filename": "NodeSyntaX/data/logs/2026-12-25-sensor.csv",
  "payload": "10:00,24.6,OK"
}`,
    troubleshooting: [
      'If you see "File path is required", fill Filename in the node or pass msg.filename from an upstream node.',
      'Parent folders are created automatically when writing or appending.',
    ],
    tips: ['Inspect files inside NodeSyntaX/data/ quickly from the Traffic tab under "Workspace Files".'],
  },
  'file in': {
    summary: 'Reads a file from anywhere on disk (or relative to NodeSyntaX/data/) and emits its contents in msg.payload.',
    details: [
      'Accepts full PC paths, ~/... home paths, relative paths (resolved inside NodeSyntaX/data/), dynamic variables (msg./flow./global./env.), and {{date}} / {{msg.topic}} placeholders.',
      'Can output the whole file as text, parse JSON automatically, or emit one message per line with msg.parts.',
    ],
    inputs: [{ name: 'filename', type: 'string', description: 'Dynamic path override when the node Filename field is blank.' }],
    outputs: [
      { name: 'payload', type: 'string | object | array', description: 'Full file text, parsed JSON object, or one message per line.' },
      { name: 'filename', type: 'string', description: 'Resolved absolute path that was read.' },
    ],
    sampleInput: `// Read a file dynamically
return { filename: "sample.txt" };`,
    sampleOutput: `{
  "filename": "NodeSyntaX/data/sample.txt",
  "payload": "sensor_id,location,threshold_c\\ntemp-01,Server Room,28"
}`,
    troubleshooting: [
      'ENOENT: Double-check the path exists on the machine running the NodeSyntaX server (relative paths start at NodeSyntaX/data/).',
      'SyntaxError on JSON mode: Switch Format to "UTF-8 string" first to inspect what the file contains.',
    ],
  },

  // ======================== DASHBOARD ========================
  ui_gauge: {
    summary: 'Displays a live numeric value as an arc gauge on the Dashboard view.',
    inputs: [{ name: 'payload', type: 'number', description: 'Numeric reading rendered inside Min–Max range.' }],
    tips: ['Set Label, Group, Units, Min, and Max so the gauge scales clearly.'],
  },
  ui_chart: {
    summary: 'Plots incoming numeric readings as a live rolling line chart on the Dashboard view.',
    inputs: [{ name: 'payload', type: 'number', description: 'Data point appended to the time series.' }],
    sampleInput: 'return { topic: "Temperature", payload: 26.4 };',
    tips: ['Set Label and Group to organize charts neatly; convert strings to Number before wiring in.'],
  },
  ui_text: {
    summary: 'Displays a formatted text readout card on the Dashboard view.',
    inputs: [{ name: 'payload', type: 'any', description: 'Text or value displayed next to the label.' }],
    sampleInput: 'return { payload: "Running — 98.4%" };',
    tips: ['Objects are formatted nicely; pair with a Template node for custom units or formatting.'],
  },
  ui_button: {
    summary: 'Renders an interactive button on the Dashboard that injects a message when clicked.',
    outputs: [
      { name: 'payload', type: 'any', description: 'Configured payload value emitted on click.' },
      { name: 'topic', type: 'string', description: 'Optional topic string.' },
    ],
    tips: ['Click Deploy before testing the button on the Dashboard tab.'],
  },
  ui_switch: {
    summary: 'Renders an on/off toggle switch on the Dashboard that emits state changes.',
    inputs: [{ name: 'payload', type: 'boolean', description: 'Updates the switch state programmatically.' }],
    outputs: [{ name: 'payload', type: 'boolean | any', description: 'Emits the configured On or Off value when toggled.' }],
    tips: ['Wire a feedback message back into the input to keep the toggle synced with PLC coil state.'],
  },
  // ======================== INDUSTRIAL ========================
  'tcp in': {
    summary: 'Receives raw TCP stream data in server (listen) or client (connect) mode.',
    details: [
      'Server mode listens on a local port (leave Host blank to bind 0.0.0.0).',
      'Client mode connects outward to a remote device IP and port.',
    ],
    outputs: [
      { name: 'payload', type: 'string | Buffer | object', description: 'Received bytes formatted as UTF-8, hex, Buffer, or parsed JSON.' },
      { name: 'ip / port', type: 'string / number', description: 'Remote peer IP address and port.' },
    ],
    troubleshooting: [
      'EADDRINUSE: Another app or node is already listening on that port — pick a different port.',
      'ECONNREFUSED (client mode): Verify the target device is powered on, reachable, and listening on that port.',
    ],
    tips: ['Leave host blank in server mode to accept connections from any network interface (0.0.0.0).'],
  },
  'tcp out': {
    summary: 'Sends msg.payload over a TCP socket to your target host/port, with optional reply capture.',
    inputs: [
      { name: 'payload', type: 'string | Buffer | object', description: 'UTF-8 text, JSON object, Buffer, or hex string.' },
      { name: 'host / port', type: 'string / number', description: 'Optional per-message overrides for target IP and port.' },
    ],
    outputs: [{ name: 'payload', type: 'string | Buffer | object', description: 'Reply bytes when Expect Reply is enabled.' }],
    sampleInput: `return {
  host: "192.168.1.50",
  port: 4001,
  payload: "STATUS\\r\\n"
};`,
    troubleshooting: [
      'Timeout waiting for reply: Make sure the device sends a response and check line endings (\\r\\n vs \\n) or Encoding (hex vs utf8).',
    ],
  },
  'udp in': {
    summary: 'Listens for UDP datagrams on a local port, with optional multicast group join.',
    outputs: [
      { name: 'payload', type: 'string | Buffer | object', description: 'Received datagram formatted as UTF-8, hex, Buffer, or JSON.' },
      { name: 'ip / port', type: 'string / number', description: 'Sender IP address and port.' },
    ],
    troubleshooting: [
      'EADDRINUSE: Another process or node is already bound to that UDP port.',
      'No packets received: Check firewall rules and verify sender IP/port match your listen port.',
    ],
    tips: ['Avoid privileged ports (<1024) on Linux unless running with appropriate permissions.'],
  },
  'udp out': {
    summary: 'Sends UDP datagrams to a host/port with optional broadcast and reply wait.',
    inputs: [
      { name: 'payload', type: 'string | Buffer | object', description: 'Datagram payload.' },
      { name: 'host / port', type: 'string / number', description: 'Optional per-message overrides.' },
    ],
    outputs: [{ name: 'payload', type: 'string | Buffer | object', description: 'Reply datagram when Expect Reply is enabled.' }],
    sampleInput: 'return {\n  host: "192.168.1.50",\n  port: 5000,\n  payload: "PING"\n};',
    troubleshooting: [
      'UDP is connectionless — use Expect Reply or verify reception on the target device if no response arrives.',
    ],
  },
  'modbus tcp': {
    summary: 'Native Modbus TCP (MBAP/PDU) client — no extra npm package needed. Supports FC01–FC16.',
    details: [
      'Common TCP port: 502. Standard Unit ID: 1 (or 0–247 for gateways/serial bridges).',
      'Read codes: FC01 (Coils), FC02 (Discrete Inputs), FC03 (Holding Registers), FC04 (Input Registers).',
      'Write codes: FC05 (Single Coil), FC06 (Single Register), FC15 (Multiple Coils, max 1968), FC16 (Multiple Registers, max 123).',
      'Supports uint16, int16, uint32, int32, float32, bool, hex, utf8, and raw Buffer decoding.',
    ],
    inputs: [
      { name: 'payload', type: 'number | boolean | array', description: 'Value(s) to write for FC05, FC06, FC15, or FC16.' },
      { name: 'host / port', type: 'string / number', description: 'Optional overrides for PLC IP and port (default 502).' },
      { name: 'unitId / fc / address / quantity', type: 'number', description: 'Optional per-message overrides (0-based register address!).' },
    ],
    outputs: [{ name: 'payload', type: 'number | boolean | array | object', description: 'Decoded coil/register values or { functionCode, address, ok: true } for writes.' }],
    sampleInput: `// Read 4 Holding Registers (FC03) starting at address 0
return {
  host: "192.168.1.10",
  port: 502,
  unitId: 1,
  fc: 3,
  address: 0,
  quantity: 4,
  dataType: "uint16"
};`,
    sampleOutput: `{
  "protocol": "modbus-tcp",
  "unitId": 1,
  "fc": 3,
  "address": 0,
  "quantity": 4,
  "payload": [245, 1020, 0, 1]
}`,
    troubleshooting: [
      'Exception 0x02 (Illegal Data Address): Addresses are 0-based! If your PLC manual says 40001, enter 0. For 40100, enter 99.',
      'Exception 0x01 (Illegal Function): That PLC register area does not support the chosen FC code.',
      'Exception 0x03 (Illegal Data Value): Check quantity (max 125 read / 123 write) and dataType.',
      'ECONNREFUSED / timeout: Check PLC Modbus TCP server is enabled on port 502 and firewall allows TCP 502.',
    ],
    resources: [
      { label: 'Default Port', detail: 'TCP 502' },
      { label: 'Extra Package Needed', detail: 'None (built-in native driver)' },
    ],
  },
  'modbus rtu': {
    summary: 'Modbus RTU client with CRC-16 validation — works natively over TCP serial gateways, or directly via RS-485 USB/COM ports.',
    details: [
      'Transport "rtu-over-tcp": Built-in, no extra package needed. Sends RTU + CRC-16 frames through a serial-to-Ethernet converter.',
      'Transport "serial": Direct RS-485/COM port access using the optional "serialport" package. Automatically scales idle gap for low baud rates and protects against hung USB-serial disconnects.',
    ],
    inputs: [
      { name: 'payload', type: 'number | boolean | array', description: 'Value(s) to write for FC05/FC06/FC15/FC16.' },
      { name: 'serialPort', type: 'string', description: 'COM port or tty path (e.g. COM3 or /dev/ttyUSB0) for serial mode.' },
      { name: 'baudRate / parity', type: 'number / string', description: 'Must match slave device (commonly 9600 8N1 or 19200 8E1).' },
    ],
    outputs: [{ name: 'payload', type: 'number | boolean | array | object', description: 'Decoded RTU response after CRC-16 check.' }],
    sampleInput: `// Direct RS-485 read (serial mode)
return {
  transport: "serial",
  serialPort: "COM3",
  baudRate: 9600,
  parity: "none",
  unitId: 1,
  fc: 3,
  address: 0,
  quantity: 2
};`,
    troubleshooting: [
      'CRC mismatch error: Check baudRate, parity (none/even/odd), stopBits, A/B RS-485 wire polarity, and termination resistor (120Ω).',
      'Serial response timeout: Confirm Unit ID matches the slave and no other app holds the COM port open.',
    ],
    resources: [
      { label: 'Optional Serial Driver', detail: 'cd NodeSyntaX/nodes && npm install serialport' },
      { label: 'RTU-over-TCP Driver', detail: 'None (built-in native driver)' },
    ],
  },
  slmp: {
    summary: 'Native Mitsubishi SLMP 3E (Binary or ASCII) client over TCP or UDP — no extra npm package needed.',
    details: [
      'Supported devices: D, W, R, ZR, SD (word devices) and M, X, Y, B, L, SM (bit devices).',
      'Default Mitsubishi GX Works3 / iQ-R / iQ-F SLMP port is typically 5007 (or user-configured 5000–5010).',
    ],
    inputs: [
      { name: 'payload', type: 'number | boolean | array', description: 'Value(s) to write when action is "write".' },
      { name: 'device / address / points', type: 'string / number', description: 'Override e.g. device: "D", address: 100, points: 4.' },
    ],
    outputs: [{ name: 'payload', type: 'number | boolean | array | object', description: 'Decoded word/bit values or { ok: true, endCode: 0 }.' }],
    sampleInput: `// Read D100..D103 as 16-bit unsigned integers
return {
  host: "192.168.1.20",
  port: 5007,
  frame: "3e-bin",
  action: "read",
  device: "D",
  address: 100,
  points: 4,
  dataType: "uint16"
};`,
    troubleshooting: [
      'SLMP error endCode: Check that the PLC Ethernet port is configured for "SLMP / MC Protocol" with Binary (or ASCII) matching this node.',
      'Wrong values on 3E-ASCII vs 3E-Bin: Switch Frame Type to match your GX Works port setting.',
    ],
    resources: [
      { label: 'Common Ports', detail: 'TCP/UDP 5007 (or configured in GX Works)' },
      { label: 'Extra Package Needed', detail: 'None (built-in native driver)' },
    ],
  },
  'mc protocol': {
    summary: 'Native Mitsubishi MELSEC MC Protocol 3E (Binary or ASCII) client over TCP or UDP — no extra npm package needed.',
    details: [
      'Shares the native 3E frame engine with SLMP. Supports D, W, R, ZR, SD, M, X, Y, B, L, and SM devices.',
    ],
    inputs: [{ name: 'payload', type: 'number | boolean | array', description: 'Value(s) to write when action is "write".' }],
    outputs: [{ name: 'payload', type: 'number | boolean | array | object', description: 'Decoded MELSEC device values.' }],
    sampleInput: `// Write 1234 to D200
return {
  host: "192.168.1.20",
  port: 5000,
  frame: "3e-bin",
  action: "write",
  device: "D",
  address: 200,
  points: 1,
  dataType: "int16",
  payload: 1234
};`,
    troubleshooting: [
      'Enable "Allow Online Change / MC Protocol" in GX Works2/3 Ethernet parameters.',
    ],
  },
  fins: {
    summary: 'Native Omron FINS/TCP (with automatic node-address handshake) and FINS/UDP client — no extra npm package needed.',
    details: [
      'Default Omron FINS port: 9600 (TCP or UDP).',
      'Supported memory areas: DM, CIO, WR, HR, and AR. Bit writes accept single booleans or arrays of booleans.',
      'TCP mode performs the FINS/TCP node address handshake automatically and checks the handshake error code.',
    ],
    inputs: [
      { name: 'payload', type: 'number | boolean | array', description: 'Value(s) to write when action is "write".' },
      { name: 'area / address / points', type: 'string / number', description: 'Memory area (DM/CIO/WR/HR/AR), starting word, and point count.' },
    ],
    outputs: [{ name: 'payload', type: 'number | boolean | array | object', description: 'Decoded PLC memory values or { ok: true }.' }],
    sampleInput: `// Read DM100..DM101 (2 words)
return {
  host: "192.168.1.30",
  port: 9600,
  transport: "tcp",
  action: "read",
  area: "DM",
  address: 100,
  points: 2,
  dataType: "uint16"
};`,
    troubleshooting: [
      'FINS/TCP handshake error: Another client may already hold the configured FINS node number, or the PLC IP table rejects this PC.',
      'FINS error code 0x0101 / 0x0202: Verify DNA/DA1/DA2 and SNA/SA1/SA2 match the Omron Sysmac/CX-Programmer network table.',
    ],
    resources: [
      { label: 'Default Port', detail: 'TCP/UDP 9600' },
      { label: 'Extra Package Needed', detail: 'None (built-in native driver)' },
    ],
  },
  s7: {
    summary: 'Native Siemens S7 ISO-on-TCP (RFC1006 / COTP / S7Comm) client — no extra npm package needed.',
    details: [
      'Default port: TCP 102.',
      'Typical Rack/Slot pairs — S7-1200 / S7-1500: rack 0, slot 1. S7-300 / S7-400: rack 0, slot 2.',
      'Supported areas: DB (Data Block), M (Merker), I/E (Inputs), Q/A (Outputs).',
      'Validates both COTP Connection Confirm and S7 SetupComm responses.',
    ],
    inputs: [
      { name: 'payload', type: 'number | boolean | array', description: 'Value(s) to write when action is "write".' },
      { name: 'area / dbNumber / byteOffset / bitOffset', type: 'string / number', description: 'Target PLC memory address override.' },
    ],
    outputs: [{ name: 'payload', type: 'number | boolean | array | object', description: 'Decoded DB, M, I, or Q value(s).' }],
    sampleInput: `// Read DB1.DBW0 (int16) from an S7-1200/1500
return {
  host: "192.168.1.40",
  port: 102,
  rack: 0,
  slot: 1,
  action: "read",
  area: "DB",
  dbNumber: 1,
  byteOffset: 0,
  length: 1,
  dataType: "int16"
};`,
    troubleshooting: [
      'MOST COMMON FIX (S7-1200/1500): In TIA Portal, enable "Permit access with PUT/GET communication" in CPU Protection & Security.',
      'Item error 0x05 / 0x0a: Disable "Optimized block access" on your DB in TIA Portal so fixed byte offsets exist.',
      'COTP connection rejected: Check rack and slot numbers (slot 1 for S7-1200/1500, slot 2 for S7-300/400).',
    ],
    resources: [
      { label: 'Default Port', detail: 'TCP 102' },
      { label: 'Extra Package Needed', detail: 'None (built-in native driver)' },
    ],
  },
  'ethernet ip': {
    summary: 'Native EtherNet/IP RegisterSession + SendRRData tag read/write client (Allen-Bradley / Logix / Omron NX) — no extra npm package needed.',
    details: [
      'Default port: TCP 44818.',
      'Encodes BOOL tags as 1 byte (CIP type 0x00C1), INT/UINT as 2 bytes (0x00C3), DINT/UDINT as 4 bytes (0x00C4), and REAL as 4 bytes (0x00CA).',
      'Checks RegisterSession encapsulation status before issuing tag requests.',
    ],
    inputs: [
      { name: 'payload', type: 'number | boolean | array', description: 'Value(s) to write when action is "write".' },
      { name: 'tag / elements / dataType', type: 'string / number', description: 'Tag name (supports dot paths like Motor.Speed) and element count.' },
    ],
    outputs: [{ name: 'payload', type: 'any', description: 'Decoded tag value(s) or { ok: true }.' }],
    sampleInput: `// Read a REAL tag from ControlLogix/CompactLogix
return {
  host: "192.168.1.50",
  port: 44818,
  action: "read",
  tag: "Line1.Temperature",
  elements: 1,
  dataType: "float32"
};`,
    troubleshooting: [
      'CIP status 0x04 / 0x05: Tag name not found or misspelled (check exact controller-scope name or Program:Main.TagName).',
      'CIP status 0x13 / 0x15: Data type mismatch — match dataType (bool, int16, int32, float32) to the PLC tag type.',
    ],
    resources: [
      { label: 'Default Port', detail: 'TCP 44818' },
      { label: 'Extra Package Needed', detail: 'None (built-in native driver)' },
    ],
  },
  cip: {
    summary: 'Native CIP explicit messaging client (Service / Class / Instance / Attribute or ANSI tag path) over EtherNet/IP.',
    details: ['Use for low-level EtherNet/IP device attributes (e.g. Identity Object Class 0x01, Instance 0x01, Attribute 0x01).'],
    inputs: [
      { name: 'payload', type: 'Buffer | string', description: 'Optional hex bytes or Buffer payload for write services.' },
      { name: 'service / classId / instanceId / attributeId', type: 'number', description: 'CIP explicit message path overrides.' },
    ],
    outputs: [{ name: 'payload', type: 'Buffer | any', description: 'Decoded CIP response data.' }],
    sampleInput: `// Get Attribute Single (0x0E) -> Identity Vendor ID (Class 1, Inst 1, Attr 1)
return {
  host: "192.168.1.50",
  port: 44818,
  service: 14,
  classId: 1,
  instanceId: 1,
  attributeId: 1,
  dataType: "uint16"
};`,
  },
  coap: {
    summary: 'Native RFC 7252 CoAP client over UDP (GET, POST, PUT, DELETE; CON/NON) — no extra npm package needed.',
    details: ['Default CoAP port: UDP 5683. Auto-parses JSON responses when Datatype is set to "auto" or "json".'],
    inputs: [
      { name: 'payload', type: 'string | object | Buffer', description: 'Optional request body for POST/PUT.' },
      { name: 'path / method', type: 'string', description: 'Optional resource path (e.g. /sensors/temp) and HTTP-like verb.' },
    ],
    outputs: [
      { name: 'payload', type: 'string | object', description: 'Response payload.' },
      { name: 'coapCode', type: 'string', description: 'CoAP status code (e.g. 2.05 Content, 2.01 Created, 4.04 Not Found).' },
    ],
    sampleInput: `return {
  host: "192.168.1.60",
  port: 5683,
  method: "GET",
  path: "/sensors/temp"
};`,
  },
  'rest api': {
    summary: 'REST API client supporting Bearer, Basic, and API-Key header auth, dynamic URLs/paths, and JSON/text output.',
    details: [
      'Headers field must be a JSON object (e.g. { "X-Custom": "1" }), not an array.',
      'Blocks cloud metadata hosts automatically for safety.',
    ],
    inputs: [
      { name: 'payload', type: 'any', description: 'Request body sent for POST, PUT, or PATCH.' },
      { name: 'url / path / headers', type: 'string / object', description: 'Optional runtime overrides.' },
    ],
    outputs: [
      { name: 'payload', type: 'object | string', description: 'Parsed JSON or raw text response.' },
      { name: 'statusCode', type: 'number', description: 'HTTP status code.' },
      { name: 'headers', type: 'object', description: 'Response headers map.' },
    ],
    troubleshooting: [
      'Invalid JSON in Headers field: Make sure all keys and string values use double quotes { "Accept": "application/json" }.',
    ],
  },
  canbus: {
    summary: 'CANbus RX/TX via built-in TCP-SLCAN bridge, or directly on Linux SocketCAN interfaces when "socketcan" is installed.',
    details: [
      'Standard 11-bit CAN IDs: 0x0–0x7FF. Extended 29-bit IDs: 0x0–0x1FFFFFFF.',
      'SocketCAN mode listens live for incoming frames and stops cleanly when the flow stops.',
    ],
    inputs: [
      { name: 'payload', type: 'string | Buffer | array', description: 'Up to 8 bytes to transmit (e.g. "DE AD BE EF" or [1, 2, 3, 4]).' },
      { name: 'canId / extended', type: 'string / boolean', description: 'Hex frame ID (e.g. "123") and extended 29-bit flag.' },
    ],
    outputs: [{ name: 'payload', type: 'object', description: 'Frame object with id, extended/ext, data (hex), and bytes/rawId.' }],
    sampleInput: `// Transmit 4 bytes on standard ID 0x123
return {
  canId: "123",
  extended: false,
  payload: "11 22 33 44"
};`,
    troubleshooting: [
      'Invalid CAN Frame ID: Use hex digits only (0x prefix optional) within 0–7FF (standard) or 0–1FFFFFFF (extended).',
      'Linux SocketCAN setup: Bring the interface up first with: sudo ip link set can0 up type can bitrate 500000',
    ],
    resources: [
      { label: 'TCP-SLCAN Driver', detail: 'None (built-in native bridge)' },
      { label: 'Linux SocketCAN Driver', detail: 'cd NodeSyntaX/nodes && npm install socketcan' },
    ],
  },
  canopen: {
    summary: 'CANopen SDO read/write transceiver over TCP-SLCAN bridge (built-in) or Linux SocketCAN.',
    details: ['Node ID must be 1–127. Object Index must be hex 0x0000–0xFFFF (e.g. "1000" for Device Type).'],
    inputs: [
      { name: 'payload', type: 'number | array', description: 'Value to write for SDO Download (write).' },
      { name: 'nodeId / index / subindex / action', type: 'number / string', description: 'Target CANopen SDO parameters.' },
    ],
    outputs: [{ name: 'payload', type: 'object', description: 'Transmitted SDO frame summary or received CANopen frame.' }],
    sampleInput: `// Read Device Type (0x1000:00) on Node 1
return {
  nodeId: 1,
  action: "read",
  index: "1000",
  subindex: 0,
  dataType: "uint32"
};`,
    resources: [
      { label: 'Optional SocketCAN Driver', detail: 'cd NodeSyntaX/nodes && npm install socketcan' },
    ],
  },
  'opcua client': {
    summary: 'Full OPC UA Client supporting Read, Write, Browse, and live Subscriptions (with automatic subscribe on deploy).',
    details: [
      'Requires "node-opcua" (or "node-opcua-client") installed in NodeSyntaX/nodes or project node_modules.',
      'Automatically pairs SecurityPolicy (Basic256Sha256) when Security Mode is set to Sign or SignAndEncrypt.',
      'On Write, if msg.dataType is omitted, it reads the node\'s existing DataType first to prevent BadTypeMismatch errors on real PLCs.',
      'Uses createSubscription2 (with ClientSubscription fallback) and cleans up sockets cleanly on Stop or error.',
    ],
    inputs: [
      { name: 'endpoint', type: 'string', description: 'OPC UA server URL, e.g. opc.tcp://192.168.1.100:4840.' },
      { name: 'action', type: 'string', description: 'read | write | browse | subscribe.' },
      { name: 'nodeId', type: 'string', description: 'Target NodeId, e.g. ns=2;s=Temperature (or ObjectsFolder for browse).' },
      { name: 'payload', type: 'any', description: 'Value to write when action is "write".' },
      { name: 'dataType', type: 'string', description: 'Optional explicit type: Boolean, Int16, Int32, UInt16, UInt32, Float, Double, String, DateTime.' },
    ],
    outputs: [
      { name: 'payload', type: 'any', description: 'Read/subscribed value, written value, or array of browsed references.' },
      { name: 'statusCode', type: 'string', description: 'OPC UA StatusCode (e.g. Good).' },
      { name: 'sourceTimestamp', type: 'Date', description: 'Server source timestamp (read/subscribe).' },
    ],
    sampleInput: `// Read a PLC tag
return {
  endpoint: "opc.tcp://192.168.1.100:4840",
  action: "read",
  nodeId: "ns=2;s=Line1.Temp"
};`,
    sampleOutput: `{
  "topic": "ns=2;s=Line1.Temp",
  "nodeId": "ns=2;s=Line1.Temp",
  "endpoint": "opc.tcp://192.168.1.100:4840",
  "payload": 24.6,
  "statusCode": "Good",
  "sourceTimestamp": "2026-12-25T10:00:00.000Z"
}`,
    troubleshooting: [
      'BadTypeMismatch: Pass explicit msg.dataType (e.g. "Int16" or "Float") if the server rejects automatic detection.',
      'BadSecurityPolicyRejected: Match Security Mode & optional msg.securityPolicy (e.g. "Basic256Sha256") with the server endpoint.',
      'Package missing error: Run the install command below inside NodeSyntaX/nodes and restart/redeploy.',
    ],
    resources: [
      { label: 'Install Driver', detail: 'cd NodeSyntaX/nodes && npm install node-opcua' },
      { label: 'Default Port', detail: 'TCP 4840 (opc.tcp://host:4840)' },
    ],
  },
  'opcua server': {
    summary: 'Real OPC UA Server node using "node-opcua" — exposes variables dynamically to external SCADA/HMI/OPC UA clients.',
    details: [
      'Starts an OPCUAServer on your chosen port and resourcePath (default /UA/NodeSyntaX) on deploy.',
      'Send a single variable via msg.topic / msg.nodeId / msg.variable + msg.payload, OR send a plain JSON object in msg.payload (with no topic) to create/update multiple tags at once.',
      'Send msg.action = "status" or "list" to inspect endpointUrl and all registered variables.',
      'When an external OPC UA client writes to any variable, this node automatically emits a message downstream with source: "opcua-client".',
    ],
    inputs: [
      { name: 'topic / nodeId / variable', type: 'string', description: 'Variable name or full NodeId (e.g. ns=1;s=MotorSpeed).' },
      { name: 'payload', type: 'any | object', description: 'Single value, or batch map { Temp: 24.5, Running: true } when no topic is set.' },
      { name: 'action', type: 'string', description: 'Optional: "status" or "list" to return current variables.' },
    ],
    outputs: [
      { name: 'endpointUrl', type: 'string', description: 'Live opc.tcp:// endpoint clients can connect to.' },
      { name: 'payload / variables', type: 'any / object', description: 'Updated value (or client-written value) and full tag snapshot.' },
    ],
    sampleInput: `// Publish multiple tags at once
return {
  payload: {
    Temperature: 24.8,
    Pressure: 1.42,
    Running: true
  }
};`,
    sampleOutput: `{
  "topic": "Temperature",
  "nodeId": "ns=1;s=Temperature",
  "endpointUrl": "opc.tcp://localhost:4840/UA/NodeSyntaX",
  "payload": 24.8,
  "source": "opcua-client"
}`,
    troubleshooting: [
      'EADDRINUSE: Port is already taken (try 4841 or stop the conflicting OPC UA server).',
      'EACCES: Ports below 1024 require elevated permissions — use 4840 or higher.',
    ],
    resources: [
      { label: 'Install Driver', detail: 'cd NodeSyntaX/nodes && npm install node-opcua' },
      { label: 'Default Resource Path', detail: '/UA/NodeSyntaX' },
    ],
  },
  ethercat: {
    summary: 'EtherCAT master PDO read/write node — dynamically loads "node-ethercat" or "soem" from NodeSyntaX/nodes.',
    details: [
      'Supports readPDO / writePDO, read / write, and sendProcessData / receiveProcessData + getInput / setOutput APIs.',
      'Calls init()/open()/start() automatically on new master instances and closes handles cleanly on Stop.',
    ],
    inputs: [
      { name: 'payload', type: 'string | Buffer | array', description: 'Hex bytes or Buffer to write to slave PDO outputs.' },
      { name: 'interface / slavePosition / offset / length', type: 'string / number', description: 'NIC name (e.g. eth0) and PDO byte range.' },
    ],
    outputs: [{ name: 'payload', type: 'string', description: 'Read or written PDO bytes as uppercase hex (plus msg.rawBuffer).' }],
    troubleshooting: [
      'Permission denied on eth0: Raw Ethernet sockets require root or CAP_NET_RAW capability on Linux.',
      'No slaves found: Confirm the Ethernet cable is connected to a live EtherCAT slave and NIC name matches `ip link`.',
    ],
    resources: [
      { label: 'Install Driver', detail: 'cd NodeSyntaX/nodes && npm install node-ethercat' },
    ],
  },
  profinet: {
    summary: 'PROFINET IO node — uses "profinet"/"node-profinet" when installed, OR built-in native UDP port 34964 exchange when Device IP/Host is set.',
    details: [
      'Library mode supports ProfinetClient / Profinet read & write by slot and subslot.',
      'Native UDP mode sends acyclic DCE/RPC read/write frames directly to UDP 34964 (with metadata-host safety check).',
    ],
    inputs: [
      { name: 'payload', type: 'string | Buffer | array', description: 'Optional hex bytes to write when action is "write".' },
      { name: 'host / port / slot / subslot', type: 'string / number', description: 'Device IP, UDP port (default 34964), slot, and subslot.' },
    ],
    outputs: [{ name: 'payload', type: 'string | any', description: 'Hex response buffer (native UDP) or library result.' }],
    troubleshooting: [
      'PROFINET UDP timeout: Verify UDP port 34964 is reachable and the device IP matches your subnet.',
    ],
    resources: [
      { label: 'Native UDP Port', detail: 'UDP 34964 (built-in when Host/IP is provided)' },
      { label: 'Optional Driver', detail: 'cd NodeSyntaX/nodes && npm install node-profinet' },
    ],
  },
  profibus: {
    summary: 'PROFIBUS DP RS-485 node — uses dedicated "profibus" package OR built-in SD2 framing over "serialport" (8E1).',
    details: [
      'Built-in serial SD2 framing automatically scans past occasional RS-485 TX/RX turnaround noise bytes and validates LE/LEr and FCS checksum.',
      'Station address must be 0–126 and baud rate must match the bus (commonly 19200 or 187500).',
    ],
    inputs: [
      { name: 'payload', type: 'string | Buffer | array', description: 'Data bytes to send when action is "write".' },
      { name: 'serialPort / baudRate / stationAddress', type: 'string / number', description: 'RS-485 port, baud rate, and slave address (0–126).' },
    ],
    outputs: [
      { name: 'payload', type: 'string', description: 'Response frame data bytes (uppercase hex).' },
      { name: 'frameType / checksumValid', type: 'string / boolean', description: 'Detected frame type (SC/SD1/SD2/RAW) and FCS checksum check.' },
    ],
    troubleshooting: [
      'checksumValid: false — Verify parity is Even (8E1), baud rate matches all stations, and bus termination is enabled at both ends.',
      'Station address error: Valid PROFIBUS DP addresses are 0–126.',
    ],
    resources: [
      { label: 'Install Driver', detail: 'cd NodeSyntaX/nodes && npm install profibus serialport' },
    ],
  },

  // ================= DATABASE (SQL) =================
  sqlite: {
    summary: 'Executes SQL queries against a local SQLite database file inside the workspace data folder using Node’s built-in SQLite engine.',
    details: [
      'Supports Fixed Statement, Via msg.topic, Prepared Statement (with msg.params), and Batch modes.',
      'Parameterized queries prevent SQL injection when inserting dynamic payload values.',
      'Relative database paths are sandboxed inside NodeSyntaX/data/.',
    ],
    inputs: [
      { name: 'topic', type: 'string', description: 'SQL query string when SQL Query mode is set to Via msg.topic.' },
      { name: 'params', type: 'array | object', description: 'Bind parameters for prepared statements (e.g. [25, "ok"] or { $id: 1 }).' },
    ],
    outputs: [
      { name: 'payload', type: 'array | object', description: 'Result rows for SELECT queries, or { changes, lastInsertRowid } for writes.' },
    ],
    example: {
      title: 'Parameterized Insert',
      code: 'msg.topic = "INSERT INTO logs(temp, unit) VALUES (?, ?)";\nmsg.params = [24.6, "C"];\nreturn msg;',
    },
    tips: ['Red broken incoming wire indicates a missing database path, syntax error, or parameter mismatch.'],
  },
  mysql: {
    summary: 'Connects to a MySQL or MariaDB server to run queries, stored procedures, and parameterized writes.',
    details: [
      'Uses connection pooling and supports SSL/TLS connections.',
      'Query can be configured statically in the node or supplied dynamically via msg.topic.',
    ],
    inputs: [
      { name: 'topic', type: 'string', description: 'SQL query to execute (overrides configured query).' },
      { name: 'payload', type: 'array | object', description: 'Optional bind parameters for ? placeholders.' },
    ],
    outputs: [
      { name: 'payload', type: 'array | object', description: 'Returned result rows or MySQL ResultSetHeader.' },
    ],
    example: {
      title: 'Select Query via msg.topic',
      code: 'msg.topic = "SELECT id, value FROM sensors WHERE id = ?";\nmsg.payload = [101];\nreturn msg;',
    },
    tips: ['Ensure the database host is reachable from the server runtime and credentials are valid.'],
  },
  postgres: {
    summary: 'Executes SQL queries against PostgreSQL databases with $1, $2 positional parameters and SSL support.',
    details: [
      'Supports connection strings or separate host/port/database/user/password fields.',
      'Returns full pg result rows in msg.payload and metadata (rowCount, fields) in msg.pg.',
    ],
    inputs: [
      { name: 'topic', type: 'string', description: 'SQL statement (when query mode uses msg.topic).' },
      { name: 'params', type: 'array', description: 'Positional parameter values matching $1, $2, ... placeholders.' },
    ],
    outputs: [
      { name: 'payload', type: 'array', description: 'Array of rows returned by PostgreSQL.' },
      { name: 'rowCount', type: 'number', description: 'Number of rows matched or affected.' },
    ],
    example: {
      title: 'Parameterized SELECT',
      code: 'msg.topic = "SELECT * FROM devices WHERE status = $1 LIMIT 20";\nmsg.params = ["online"];\nreturn msg;',
    },
  },
  mssql: {
    summary: 'Connects to Microsoft SQL Server (MSSQL) to run T-SQL queries and parameterized commands.',
    inputs: [
      { name: 'topic', type: 'string', description: 'T-SQL query string to run.' },
      { name: 'params', type: 'object | array', description: 'Named or positional query parameters.' },
    ],
    outputs: [
      { name: 'payload', type: 'array', description: 'Recordset returned by SQL Server.' },
    ],
    tips: ['Requires mssql package installed in NodeSyntaX/nodes if not bundled on your host.'],
  },
  oracle: {
    summary: 'Executes SQL queries against Oracle Database instances using oracledb.',
    inputs: [
      { name: 'topic', type: 'string', description: 'Oracle SQL statement.' },
      { name: 'params', type: 'object | array', description: 'Bind parameters for the query.' },
    ],
    outputs: [
      { name: 'payload', type: 'array', description: 'Result rows returned by Oracle Database.' },
    ],
    resources: [
      { label: 'Install Oracle driver', detail: 'cd NodeSyntaX/nodes && npm install oracledb' },
    ],
    troubleshooting: [
      'Missing driver error: Install "oracledb" in NodeSyntaX/nodes (or Packages) and click Restart.',
    ],
    tips: ['Specify connectString as host:port/serviceName. Default port is 1521.'],
  },
  odbc: {
    summary: 'Executes SQL queries against any ODBC-compatible database via a DSN or connection string.',
    inputs: [
      { name: 'topic', type: 'string', description: 'SQL statement to run.' },
      { name: 'params', type: 'array', description: 'Optional positional parameter bindings.' },
    ],
    outputs: [
      { name: 'payload', type: 'array', description: 'Result rows from the ODBC data source.' },
    ],
    resources: [
      { label: 'Install ODBC driver', detail: 'cd NodeSyntaX/nodes && npm install odbc' },
    ],
    troubleshooting: [
      'Missing driver error: Install OS ODBC drivers (unixODBC on Linux) plus "odbc" in NodeSyntaX/nodes, then Restart.',
    ],
    tips: ['Requires system ODBC drivers and the odbc npm package in NodeSyntaX/nodes.'],
  },

  // ================= EMAIL =================
  'email out': {
    summary: 'Sends emails via SMTP with optional TLS/STARTTLS, HTML bodies, CC/BCC, and attachments.',
    details: [
      'Uses configured To, Subject, and SMTP server settings unless overridden by msg properties.',
      'Supports plain text or HTML body content plus binary Buffer or workspace file attachments.',
    ],
    inputs: [
      { name: 'payload', type: 'string | Buffer', description: 'Email body text (or HTML if enabled).' },
      { name: 'topic', type: 'string', description: 'Email subject line (overrides node Subject).' },
      { name: 'to', type: 'string', description: 'Recipient address(es), comma-separated.' },
      { name: 'cc', type: 'string', description: 'Optional CC recipients.' },
      { name: 'attachments', type: 'array', description: 'Optional nodemailer attachment objects.' },
    ],
    outputs: [
      { name: 'payload', type: 'object', description: 'SMTP send info including messageId and accepted recipients.' },
    ],
    example: {
      title: 'Send Alert Email',
      code: 'msg.to = "ops@example.com";\nmsg.topic = "High Temperature Alert";\nmsg.payload = "Rack A exceeded 38°C.";\nreturn msg;',
    },
    tips: ['For Gmail/Office 365, use an App Password rather than your regular account password.'],
  },
  'email in': {
    summary: 'Polls an IMAP mailbox on an interval (or fetches on trigger) and emits received messages into the flow.',
    details: [
      'Supports filtering by folder, unread-only, and marking fetched emails as read.',
      'Parses headers, text, HTML, and attachments into structured msg properties.',
    ],
    outputs: [
      { name: 'payload', type: 'string', description: 'Plain text body of the received email.' },
      { name: 'topic', type: 'string', description: 'Email subject.' },
      { name: 'from', type: 'string', description: 'Sender email address.' },
      { name: 'html', type: 'string', description: 'HTML body (if present).' },
      { name: 'attachments', type: 'array', description: 'Parsed attachments.' },
    ],
    tips: ['Use port 993 with TLS enabled for standard secure IMAP servers.'],
  },

  // ================= EXCEL =================
  'excel out': {
    summary: 'Creates or updates .xlsx / .csv workbooks anywhere on disk (or relative to NodeSyntaX/data/) — or outputs a Buffer.',
    details: [
      'Accepts full PC paths (quotes stripped automatically), ~/... home paths, relative paths (inside NodeSyntaX/data/), dynamic typed paths (msg./flow./global./env.), and {{msg.topic}} / {{date}} placeholders.',
      'Supports array of objects, 2D row arrays, multi-sheet writing, header bolding, auto-width, and columnDefs.',
    ],
    inputs: [
      { name: 'payload', type: 'array | object', description: 'Rows to write (array of objects or 2D array).' },
      { name: 'filename', type: 'string', description: 'Dynamic path override (e.g. reports/{{date}}.xlsx or C:\\Reports\\log.xlsx).' },
      { name: 'sheetName', type: 'string', description: 'Optional worksheet tab name override.' },
      { name: 'options', type: 'object', description: 'Runtime overrides (mode, headerRow, columnDefs, autoWidth).' },
    ],
    outputs: [
      { name: 'payload', type: 'object | Buffer', description: 'File summary ({ path, sheetName, rowsWritten, size }) or Excel Buffer.' },
    ],
    sampleInput: `return {
  filename: "reports/{{date}}-sensors.xlsx",
  sheetName: "Readings",
  payload: [
    { time: "10:00", temp: 24.5, unit: "C" },
    { time: "10:05", temp: 25.1, unit: "C" }
  ]
};`,
    troubleshooting: [
      'Permission/EBUSY error on Windows: Close the workbook in Microsoft Excel before overwriting it.',
      'No rows written: Ensure msg.payload is an object, an array of objects, or a 2D array.',
    ],
  },
  'excel in': {
    summary: 'Reads .xlsx or .csv workbooks from anywhere on disk (relative paths inside NodeSyntaX/data/) or from an incoming Buffer.',
    details: [
      'Supports full PC paths, ~/... home paths, dynamic variables (msg./flow./global./env.), and {{date}} / {{msg.topic}} placeholders.',
      'Supports selecting a sheet by name or index, custom cell ranges (e.g. A1:D20), and header row mapping.',
    ],
    inputs: [
      { name: 'payload', type: 'Buffer | string', description: 'Optional Excel Buffer or filename override.' },
      { name: 'filename', type: 'string', description: 'Full PC path or relative path inside NodeSyntaX/data/.' },
      { name: 'sheetName', type: 'string', description: 'Worksheet tab name to read.' },
      { name: 'range', type: 'string', description: 'Optional cell range (e.g. B2:E15).' },
    ],
    outputs: [
      { name: 'payload', type: 'array', description: 'Parsed worksheet rows.' },
      { name: 'sheetNames', type: 'string[]', description: 'All worksheet tab names found in the workbook.' },
    ],
    sampleInput: `return {
  filename: "reports/daily.xlsx",
  sheetName: "Sheet1"
};`,
    troubleshooting: [
      'Sheet not found: Leave Sheet Name blank once to read the first sheet and inspect msg.sheetNames in Debug.',
    ],
  },

  // ================= IFTTT & WEBHOOKS =================
  'ifttt out': {
    summary: 'Triggers an IFTTT Webhooks Maker applet with up to three custom values (value1, value2, value3).',
    inputs: [
      { name: 'payload', type: 'any', description: 'Sent as value1 (or object with { value1, value2, value3 }).' },
      { name: 'event', type: 'string', description: 'Optional IFTTT event name override.' },
    ],
    outputs: [
      { name: 'payload', type: 'object', description: 'IFTTT HTTP response body and statusCode.' },
    ],
    example: {
      title: 'Trigger IFTTT Event',
      code: 'msg.event = "machine_alert";\nmsg.payload = { value1: "Line 2", value2: "Overheat", value3: 82 };\nreturn msg;',
    },
    tips: ['Keep your IFTTT Webhook key private; it is stored as a masked password field.'],
    resources: [
      { label: 'Local .env fallback (optional)', detail: 'Set IFTTT_WEBHOOK_KEY="your_key" in root .env (or pass msg.key / set Key field).' },
    ],
  },
  'webhook in': {
    summary: 'Exposes a live inbound webhook endpoint at /webhook/<path> with optional HMAC-SHA256 signature verification.',
    details: [
      'Verifies webhook signatures using constant-time timingSafeEqual against the raw request body.',
      'Wire to an http response node if the caller expects a custom JSON response.',
    ],
    outputs: [
      { name: 'payload', type: 'any', description: 'Parsed webhook request body (JSON or text).' },
      { name: 'headers', type: 'object', description: 'HTTP request headers.' },
      { name: 'query', type: 'object', description: 'URL query string parameters.' },
      { name: 'webhookVerified', type: 'boolean', description: 'True when HMAC signature check passed.' },
    ],
    tips: ['Use a strong secret header (e.g. X-Hub-Signature-256) for production webhooks.'],
  },
  'webhook out': {
    summary: 'Sends outbound HTTP webhooks with optional HMAC-SHA256 request signing, custom headers, and automatic retries.',
    inputs: [
      { name: 'payload', type: 'any', description: 'Body serialized and POSTed to the target webhook URL.' },
      { name: 'url', type: 'string', description: 'Optional destination URL override.' },
      { name: 'headers', type: 'object', description: 'Optional extra request headers.' },
    ],
    outputs: [
      { name: 'payload', type: 'any', description: 'Remote endpoint response.' },
      { name: 'statusCode', type: 'number', description: 'HTTP status code returned.' },
    ],
    tips: ['Outbound requests are checked against private/internal network SSRF guards.'],
  },

  // ================= MCP (MODEL CONTEXT PROTOCOL) =================
  'mcp server': {
    summary: 'Hosts a live MCP JSON-RPC 2.0 Streamable HTTP server endpoint at /mcp/<path> exposing connected MCP Tools.',
    details: [
      'Automatically advertises all connected mcp tool nodes in tools/list responses.',
      'Supports optional Bearer token authentication.',
    ],
    outputs: [
      { name: 'payload', type: 'object', description: 'Incoming MCP RPC event metadata.' },
    ],
    tips: ['Connect MCP Tool nodes directly from this server or configure matching server paths.'],
  },
  'mcp tool': {
    summary: 'Defines a callable tool exposed by an MCP Server and receives arguments when a client invokes tools/call.',
    inputs: [],
    outputs: [
      { name: 'payload', type: 'object', description: 'Validated tool call arguments passed by the MCP client.' },
      { name: '_mcp', type: 'object', description: 'Correlation context required by mcp response.' },
    ],
    tips: ['Always wire the tool output through your flow logic into an mcp response node.'],
  },
  'mcp response': {
    summary: 'Returns the final result or error back to the waiting MCP client request initiated by mcp tool.',
    inputs: [
      { name: 'payload', type: 'any', description: 'Result content returned to the MCP client.' },
      { name: 'isError', type: 'boolean', description: 'Set true to mark the tool result as an error.' },
      { name: '_mcpCallId', type: 'string', description: 'Correlation ID preserved automatically from mcp tool or mcp server.' },
    ],
    outputs: [],
    troubleshooting: [
      'Missing msg._mcpCallId: Do not replace msg with a brand-new object in a Function node — mutate msg.payload and return msg instead.',
    ],
    tips: ['Always keep msg._mcpCallId intact between mcp tool and mcp response.'],
  },
  'mcp client': {
    summary: 'Calls tools or lists capabilities on an external remote MCP Streamable HTTP server.',
    inputs: [
      { name: 'payload', type: 'object', description: 'Tool arguments object for tools/call.' },
      { name: 'toolName', type: 'string', description: 'Optional override for the remote tool name.' },
    ],
    outputs: [
      { name: 'payload', type: 'any', description: 'Tool list or result payload from the remote MCP server.' },
    ],
    sampleInput: 'return {\n  toolName: "get_temperature",\n  payload: { room: "server-1" }\n};',
    tips: ['For NodeSyntaX-hosted MCP servers, point URL to http://localhost:3000/mcp/<path>.'],
  },

  // ================= AI TOOLS (SERVER-SIDE) =================
  'ai generate': {
    summary: 'Generates text, summaries, or structured JSON using the configured server-side model.',
    inputs: [
      { name: 'payload', type: 'string | object', description: 'Prompt text or data interpolated into the prompt template.' },
      { name: 'system', type: 'string', description: 'Optional system instruction override.' },
    ],
    outputs: [
      { name: 'payload', type: 'string | object', description: 'Generated text or parsed JSON response.' },
    ],
    tips: ['Set Output Mode to JSON when chaining directly into switch, database, or dashboard nodes.'],
    resources: [
      { label: 'Local Testing (.env)', detail: 'Create .env in the project root with GEMINI_API_KEY="your_key" and restart npm run dev.' },
    ],
  },
  'ai agent': {
    summary: 'Runs an autonomous multi-step agent loop with optional web search, URL context, and custom function tools.',
    inputs: [
      { name: 'payload', type: 'string', description: 'Task or question for the agent.' },
    ],
    outputs: [
      { name: 'payload', type: 'string', description: 'Final synthesized answer.' },
      { name: 'steps', type: 'array', description: 'Tool call trace executed during the run.' },
    ],
    resources: [
      { label: 'Local Testing (.env)', detail: 'Create .env in the project root with GEMINI_API_KEY="your_key" and restart npm run dev.' },
    ],
  },
  'ai classify': {
    summary: 'Classifies incoming text into one of your defined labels with confidence score and reasoning.',
    inputs: [
      { name: 'payload', type: 'string', description: 'Text message, email, or log line to classify.' },
    ],
    outputs: [
      { name: 'payload', type: 'object', description: '{ label, confidence, reason }.' },
    ],
    example: {
      title: 'Triage Support Ticket',
      code: 'msg.payload = "Server room AC stopped cooling and temp is rising!";\nreturn msg;',
    },
    resources: [
      { label: 'Local Testing (.env)', detail: 'Create .env in the project root with GEMINI_API_KEY="your_key" and restart npm run dev.' },
    ],
  },
  'ai extract': {
    summary: 'Extracts specified structured fields from unstructured text into a clean JSON object.',
    inputs: [
      { name: 'payload', type: 'string', description: 'Source text, invoice, email, or note.' },
    ],
    outputs: [
      { name: 'payload', type: 'object', description: 'JSON object containing the requested fields.' },
    ],
    resources: [
      { label: 'Local Testing (.env)', detail: 'Create .env in the project root with GEMINI_API_KEY="your_key" and restart npm run dev.' },
    ],
  },
  'ai search': {
    summary: 'Answers questions grounded with live web search results and returns source citations.',
    inputs: [
      { name: 'payload', type: 'string', description: 'Search query or factual question.' },
    ],
    outputs: [
      { name: 'payload', type: 'string', description: 'Grounded answer text.' },
      { name: 'sources', type: 'array', description: 'Cited web sources.' },
    ],
    resources: [
      { label: 'Local Testing (.env)', detail: 'Create .env in the project root with GEMINI_API_KEY="your_key" and restart npm run dev.' },
    ],
  },
  'ai embed': {
    summary: 'Generates numeric embedding vectors for text payloads for similarity search and clustering.',
    inputs: [
      { name: 'payload', type: 'string | string[]', description: 'Text string (or array of strings) to embed.' },
    ],
    outputs: [
      { name: 'payload', type: 'number[]', description: 'Embedding vector.' },
    ],
    resources: [
      { label: 'Local Testing (.env)', detail: 'Create .env in the project root with GEMINI_API_KEY="your_key" and restart npm run dev.' },
    ],
  },

  // ================= DASHBOARD TEMPLATE & MEDIA =================
  ui_template: {
    summary: 'Renders custom HTML, CSS, and JavaScript inside a sandboxed Dashboard frame — or generates HTML server-side using C# (dotnet SDK).',
    details: [
      'HTML mode renders Mustache placeholders like {{payload}} and {{topic}} on each incoming message.',
      'Inside the frame, call window.send(data) to emit messages back out of the node into your flow.',
      'Listen for window.addEventListener("message", e => ...) with e.data.type === "nodesyntax:msg" for live updates without full reload.',
      'C# mode pipes msg JSON to stdin of a local dotnet run program and renders stdout HTML.',
    ],
    inputs: [
      { name: 'payload', type: 'any', description: 'Data passed into {{payload}} and posted to the sandboxed frame.' },
    ],
    outputs: [
      { name: 'payload', type: 'any', description: 'Value sent when the widget calls window.send(payload).' },
    ],
    example: {
      title: 'Interactive HTML Card',
      code: '<div style="padding:12px">\n  <h3>Temp: {{payload}} °C</h3>\n  <button onclick="window.send({ ack: true })">Acknowledge</button>\n</div>',
    },
    tips: ['Also available as a draggable HTML Template card inside Dashboard → Edit Layout.'],
  },
  ui_media: {
    summary: 'Displays images, animated GIFs, videos, audio clips, SVG vector graphics, and PDFs directly in the Dashboard.',
    details: [
      'Supports direct local file uploads saved securely to NodeSyntaX/data/media/.',
      'Accepts HTTP(S) URLs, base64 data URIs, { url, mediaType, caption } objects, or raw binary Buffers from file in / http request.',
      'Unsafe URL schemes (like javascript:) are blocked automatically with a red node error status.',
    ],
    inputs: [
      { name: 'payload', type: 'string | Buffer | object', description: 'URL string, data URI, binary Buffer (auto-detected MIME), or { url, mediaType, caption }.' },
      { name: 'mimeType', type: 'string', description: 'Optional MIME hint when sending a raw Buffer.' },
    ],
    outputs: [],
    example: {
      title: 'Update Media Dynamically',
      code: 'msg.payload = {\n  url: "https://example.com/status.gif",\n  mediaType: "gif",\n  caption: "Line 1 Live Snapshot"\n};\nreturn msg;',
    },
    tips: ['You can also drag a Media (Img / Video / GIF) card directly in Dashboard → Edit Layout.'],
    resources: [
      { label: 'Upload limit & formats', detail: 'Max 25 MB per file. Allowed: png, jpg, gif, webp, bmp, avif, ico, svg, mp4, webm, ogv, mov, mp3, wav, ogg, m4a, pdf.' },
    ],
  },
  ui_table: {
    summary: 'Displays arrays of JSON objects as a sortable, searchable, paginated table in the Dashboard with CSV export.',
    inputs: [
      { name: 'payload', type: 'array', description: 'Array of row objects (e.g. [{ tag: "T1", value: 24.5, unit: "°C" }]).' },
      { name: 'columns', type: 'string[]', description: 'Optional column order override.' },
    ],
    outputs: [
      { name: 'payload', type: 'object', description: 'Row object clicked by the operator.' },
      { name: 'event', type: 'string', description: 'Set to "row_click".' },
    ],
    example: {
      title: 'Send Rows to Table',
      code: 'msg.payload = [\n  { tag: "TT-101", value: 74.2, unit: "°C", status: "OK" },\n  { tag: "PT-204", value: 3.4, unit: "bar", status: "OK" }\n];\nreturn msg;',
    },
    tips: ['Export CSV neutralizes spreadsheet formulas safely.', 'Click any row to send its data downstream.'],
  },
  ui_form: {
    summary: 'Renders a configurable multi-field operator form (text, number, password, email, checkbox, select, textarea, date, time).',
    inputs: [
      { name: 'payload', type: 'object', description: 'Optional object pre-filling form fields by key.' },
    ],
    outputs: [
      { name: 'payload', type: 'object', description: 'Submitted key/value object containing all form fields.' },
    ],
    example: {
      title: 'Field Syntax',
      code: 'Device Name | device | text | true\nSetpoint | setpoint | number | true\nMode | mode | select | false | AUTO/MANUAL/OFF\nEnabled | enabled | checkbox | false',
    },
  },
  ui_dropdown: {
    summary: 'Dropdown selector widget supporting static or dynamic options and emitting the chosen value.',
    inputs: [
      { name: 'payload', type: 'string', description: 'Updates the currently selected value.' },
      { name: 'options', type: 'array', description: 'Optional array of strings or { label, value } objects to replace choices.' },
    ],
    outputs: [{ name: 'payload', type: 'string', description: 'Value of the selected option.' }],
    sampleInput: 'return { options: [{ label: "Auto", value: "auto" }, { label: "Manual", value: "manual" }], payload: "auto" };',
    tips: ['Pass msg.options to populate choices dynamically from a database or PLC list.'],
  },
  ui_numeric: {
    summary: 'Numeric stepper control (- / input / +) for precise setpoint adjustments.',
    inputs: [{ name: 'payload', type: 'number', description: 'Updates displayed value.' }],
    outputs: [{ name: 'payload', type: 'number', description: 'Clamped numeric value after adjustment.' }],
    tips: ['Configure Min, Max, and Step to prevent out-of-range PLC setpoint writes.'],
  },
  ui_slider: {
    summary: 'Continuous range slider widget emitting numeric values as it moves.',
    inputs: [{ name: 'payload', type: 'number', description: 'Updates slider position.' }],
    outputs: [{ name: 'payload', type: 'number', description: 'Current slider numeric value.' }],
    tips: ['Add a Delay/Rate-Limit node downstream if sending rapid slider drags to a PLC.'],
  },
  ui_text_input: {
    summary: 'Single-line input box supporting text, number, password, email, and time modes.',
    inputs: [{ name: 'payload', type: 'string | number', description: 'Updates the input box value.' }],
    outputs: [{ name: 'payload', type: 'string | number', description: 'Value emitted when submitted.' }],
    tips: ['Choose Password mode for sensitive tokens or PINs on operator dashboards.'],
  },
  ui_date_picker: {
    summary: 'Calendar date selector emitting ISO date strings (YYYY-MM-DD).',
    inputs: [{ name: 'payload', type: 'string', description: 'ISO date string.' }],
    outputs: [{ name: 'payload', type: 'string', description: 'Selected date (YYYY-MM-DD).' }],
    sampleOutput: '{\n  "payload": "2026-12-25"\n}',
    tips: ['Wire directly into SQL or Excel filter queries using msg.payload as the date string.'],
  },
  ui_colour_picker: {
    summary: 'Visual color selector emitting hex color codes (#rrggbb).',
    inputs: [{ name: 'payload', type: 'string', description: 'Hex color code (e.g. #1de982).' }],
    outputs: [{ name: 'payload', type: 'string', description: 'Selected hex color code.' }],
    sampleOutput: '{\n  "payload": "#1de982"\n}',
    tips: ['Great for RGB LED strips, indicator lamps, or dynamic dashboard theme accents.'],
  },
  ui_button_group: {
    summary: 'Segmented multi-option button bar ideal for SCADA operating modes (AUTO / MANUAL / OFF).',
    inputs: [
      { name: 'payload', type: 'string', description: 'Highlights the active button matching value.' },
      { name: 'options', type: 'array', description: 'Optional dynamic button list.' },
    ],
    outputs: [{ name: 'payload', type: 'string', description: 'Value of the clicked button.' }],
    sampleInput: 'return { payload: "AUTO" };',
    tips: ['Use a single string per line in Options (e.g. AUTO, MANUAL, OFF) or pass msg.options.'],
  },
  ui_toast: {
    summary: 'Displays live notification and alarm banners in the Dashboard with severity styling and dismiss button.',
    inputs: [
      { name: 'payload', type: 'string | object', description: 'Alert message text.' },
      { name: 'severity', type: 'string', description: 'Optional: info | success | warning | error.' },
      { name: 'topic', type: 'string', description: 'Optional banner heading.' },
    ],
    outputs: [],
    example: {
      title: 'Send Alarm Banner',
      code: 'msg.topic = "HIGH PRESSURE";\nmsg.severity = "error";\nmsg.payload = "PT-204 exceeded 8.5 bar limit";\nreturn msg;',
    },
  },

  // ======================== INDUSTRIAL PROTOCOL SERVERS ========================
  'modbus tcp server': {
    summary: 'Pure Node.js Modbus TCP Server (FC01–FC16) with live 65536-element coils, discrete inputs, holding registers, and input registers. Accepts client reads/writes and incoming flow messages to update register banks.',
    inputs: [
      { name: 'area', type: 'string', description: 'Optional bank to update: holding | input | coil | discrete (default: holding).' },
      { name: 'address', type: 'number', description: '0-based starting address (0–65535).' },
      { name: 'payload / value / values', type: 'number | boolean | array', description: 'Value(s) to write into the server register/coil bank.' },
      { name: 'dataType', type: 'string', description: 'Optional: uint16 | int16 | uint32 | int32 | float32 | bool.' },
    ],
    outputs: [
      { name: 'payload', type: 'number | boolean | array', description: 'Value written (or read when Emit Read Requests is enabled).' },
      { name: 'action', type: 'string', description: '"write" or "read".' },
      { name: 'fc', type: 'number', description: 'Modbus function code (1, 2, 3, 4, 5, 6, 15, or 16).' },
      { name: 'area', type: 'string', description: 'Target bank name (holding, input, coil, discrete).' },
      { name: 'address', type: 'number', description: '0-based starting register/coil address.' },
    ],
    sampleInput: 'return {\n  area: "holding",\n  address: 0,\n  dataType: "uint16",\n  payload: [100, 250, 500]\n};',
    sampleOutput: '{\n  "payload": 250,\n  "topic": "modbus/holding/1",\n  "protocol": "modbus-tcp-server",\n  "action": "write",\n  "fc": 6,\n  "area": "holding",\n  "address": 1,\n  "unitId": 1\n}',
    troubleshooting: [
      'EADDRINUSE / EACCES: Port 502 requires admin/root on Linux/macOS — use an unprivileged port like 5020 for local testing.',
      'No output on client reads: Enable "Emit Read Requests" in node properties (only writes emit by default to avoid flooding).',
      'Unit ID mismatch: Leave Unit ID Filter at 0 to accept requests for any unit ID.',
    ],
    tips: ['Zero extra packages needed — works directly with the built-in modbus tcp client node.', 'Starts with zeroed registers (no fake data).'],
  },
  'modbus rtu server': {
    summary: 'Modbus RTU Slave/Server (FC01–FC16) with strict CRC-16 validation. Runs natively over TCP (RTU-over-TCP) with zero extra packages, or over RS-485 serial when serialport is installed.',
    inputs: [
      { name: 'area', type: 'string', description: 'holding | input | coil | discrete (default: holding).' },
      { name: 'address', type: 'number', description: '0-based starting address.' },
      { name: 'payload / value / values', type: 'number | boolean | array', description: 'Value(s) to seed into the slave register/coil bank.' },
      { name: 'dataType', type: 'string', description: 'Optional: uint16 | int16 | uint32 | int32 | float32 | bool.' },
    ],
    outputs: [
      { name: 'payload', type: 'number | boolean | array', description: 'Value written (or read when Emit Read Requests is enabled).' },
      { name: 'action', type: 'string', description: '"write" or "read".' },
      { name: 'fc', type: 'number', description: 'Modbus function code (1–6, 15, 16).' },
      { name: 'unitId', type: 'number', description: 'Matched slave/unit ID.' },
    ],
    sampleInput: 'return {\n  area: "holding",\n  address: 10,\n  payload: [42, 84]\n};',
    sampleOutput: '{\n  "payload": 42,\n  "topic": "modbus-rtu/holding/10",\n  "protocol": "modbus-rtu-server",\n  "action": "write",\n  "fc": 6,\n  "unitId": 1\n}',
    troubleshooting: [
      'Bad CRC frames are silently ignored — verify client uses standard Modbus CRC-16 (little-endian).',
      'Serial mode says "install serialport": Install serialport inside NodeSyntaX/nodes and click Restart.',
    ],
    tips: ['Test immediately in RTU-over-TCP mode against the modbus rtu client node on a port like 5021.'],
  },
  'slmp server': {
    summary: 'Pure Node.js Mitsubishi SLMP 3E Server that auto-detects both 3E Binary and 3E ASCII frames on the same port. Supports word devices (D, W, R, ZR, SD) and bit devices (M, X, Y, B, L, SM).',
    inputs: [
      { name: 'device', type: 'string', description: 'Device code: D, W, R, ZR, SD, M, X, Y, B, L, SM.' },
      { name: 'address', type: 'number', description: 'Device starting address.' },
      { name: 'payload / value / values', type: 'number | boolean | array', description: 'Data to store in the server device memory.' },
      { name: 'dataType', type: 'string', description: 'Optional: uint16 | int16 | uint32 | float32 | bool.' },
    ],
    outputs: [
      { name: 'payload', type: 'number | boolean | array', description: 'Value written (or read when Emit Read Requests is enabled).' },
      { name: 'frame', type: 'string', description: 'Detected client frame format: "3e-bin" or "3e-ascii".' },
      { name: 'device', type: 'string', description: 'Mitsubishi device name (e.g. D, M).' },
      { name: 'address', type: 'number', description: 'Starting device address.' },
    ],
    sampleInput: 'return {\n  device: "D",\n  address: 100,\n  payload: [1234, 5678]\n};',
    sampleOutput: '{\n  "payload": [1234, 5678],\n  "topic": "slmp server/D100",\n  "protocol": "slmp server",\n  "frame": "3e-bin",\n  "action": "write",\n  "device": "D",\n  "address": 100\n}',
    troubleshooting: [
      'EndCode 0xC059: Unsupported device code or points out of range (1–960).',
      'Works with both Binary and ASCII clients automatically — no mode toggle needed.',
    ],
    tips: ['Zero extra packages required — pairs directly with the built-in slmp client node.'],
  },
  'mc protocol server': {
    summary: 'Pure Node.js Mitsubishi MC Protocol 3E Server (auto-detects Binary & ASCII frames). Supports D/W/R/ZR/SD word and M/X/Y/B/L/SM bit devices.',
    inputs: [
      { name: 'device', type: 'string', description: 'Device code: D, W, R, ZR, SD, M, X, Y, B, L, SM.' },
      { name: 'address', type: 'number', description: 'Device starting address.' },
      { name: 'payload / value / values', type: 'number | boolean | array', description: 'Values to seed into device memory.' },
    ],
    outputs: [
      { name: 'payload', type: 'number | boolean | array', description: 'Value written (or read when Emit Read Requests is enabled).' },
      { name: 'frame', type: 'string', description: '"3e-bin" or "3e-ascii".' },
      { name: 'device', type: 'string', description: 'Target device code.' },
    ],
    sampleInput: 'return {\n  device: "D",\n  address: 0,\n  payload: 555\n};',
    sampleOutput: '{\n  "payload": 555,\n  "topic": "mc protocol server/D0",\n  "protocol": "mc protocol server",\n  "frame": "3e-ascii",\n  "action": "write"\n}',
    troubleshooting: [
      'EndCode 0xC059: Check that device code is supported and points are 1–960.',
      'Ensure client uses 3E frame format (5000 header).',
    ],
    tips: ['Pairs directly with the built-in mc protocol client node.'],
  },
  'fins server': {
    summary: 'Pure Node.js Omron FINS Server supporting both UDP and TCP (with full FINS/TCP node-address handshake). Implements memory area read (0x0101) and write (0x0102) on DM, CIO, WR, HR, and AR.',
    inputs: [
      { name: 'area', type: 'string', description: 'DM | CIO | WR | HR | AR (default: DM).' },
      { name: 'address', type: 'number', description: 'Word address.' },
      { name: 'bitOffset', type: 'number', description: 'Bit offset (0–15) when dataType is bool.' },
      { name: 'payload / value / values', type: 'number | boolean | array', description: 'Data to store in the FINS memory area.' },
    ],
    outputs: [
      { name: 'payload', type: 'number | boolean | array', description: 'Written value (or read if Emit Read Requests is enabled).' },
      { name: 'area', type: 'string', description: 'DM, CIO, WR, HR, or AR.' },
      { name: 'address', type: 'number', description: 'Word address.' },
    ],
    sampleInput: 'return {\n  area: "DM",\n  address: 100,\n  payload: [10, 20, 30]\n};',
    sampleOutput: '{\n  "payload": 10,\n  "topic": "fins/DM/100",\n  "protocol": "fins-udp-server",\n  "action": "write",\n  "area": "DM",\n  "address": 100\n}',
    troubleshooting: [
      'Transport mismatch: Match UDP vs TCP between client and server (standard port is 9600).',
      'FINS error 0x1101: Unsupported area code — use DM, CIO, WR, HR, or AR.',
    ],
    tips: ['Zero extra packages needed — works natively with the built-in fins client node.'],
  },
  's7 server': {
    summary: 'Pure Node.js Siemens S7comm ISO-on-TCP Server (TPKT + COTP + S7). Handles COTP CR→CC handshake, SetupComm (0xF0), Read Var (0x04), and Write Var (0x05) over live DB, M, I, and Q byte buffers.',
    inputs: [
      { name: 'area', type: 'string', description: 'DB | M | I | Q (default: DB).' },
      { name: 'dbNumber', type: 'number', description: 'Data Block number when area is DB (default: 1).' },
      { name: 'byteOffset', type: 'number', description: 'Starting byte offset.' },
      { name: 'bitOffset', type: 'number', description: 'Bit offset (0–7) when dataType is bool.' },
      { name: 'payload / value', type: 'number | boolean | Buffer', description: 'Value to store.' },
      { name: 'dataType', type: 'string', description: 'uint16 | int16 | uint32 | int32 | float32 | bool | uint8 | hex | utf8.' },
    ],
    outputs: [
      { name: 'payload', type: 'string', description: 'Hex value written/read (or "1"/"0" for bits).' },
      { name: 'area', type: 'string', description: 'DB, M, I, or Q.' },
      { name: 'dbNumber', type: 'number', description: 'DB number (for DB area).' },
      { name: 'byteOffset', type: 'number', description: 'Byte offset.' },
    ],
    sampleInput: 'return {\n  area: "DB",\n  dbNumber: 1,\n  byteOffset: 0,\n  dataType: "uint16",\n  payload: 4321\n};',
    sampleOutput: '{\n  "payload": "10E1",\n  "topic": "s7/DB1/0",\n  "protocol": "s7-server",\n  "action": "write",\n  "area": "DB",\n  "dbNumber": 1,\n  "byteOffset": 0,\n  "bytes": 2\n}',
    troubleshooting: [
      'Port 102 requires admin/root on Linux/macOS — use a port like 1102 for local testing.',
      'Memory areas auto-grow up to 64 KB as needed and start zeroed.',
    ],
    tips: ['Zero extra packages needed — pairs byte-for-byte with the built-in s7 client node.'],
  },
  'ethernet ip server': {
    summary: 'Pure Node.js ODVA EtherNet/IP TCP Server. Supports RegisterSession (0x0065), UnRegisterSession (0x0066), SendRRData (0x006F), and CIP Tag Read (0x4C) / Write (0x4D) over a live tag store.',
    inputs: [
      { name: 'tag', type: 'string', description: 'Controller tag name to seed (case-sensitive).' },
      { name: 'payload / value', type: 'number | boolean | array | Buffer', description: 'Tag value to store.' },
      { name: 'dataType', type: 'string', description: 'uint16 | int16 | uint32 | float32 | bool | hex | utf8.' },
    ],
    outputs: [
      { name: 'payload', type: 'string', description: 'Hex bytes written (or read when Emit Read Requests is enabled).' },
      { name: 'tag', type: 'string', description: 'Target CIP tag name.' },
      { name: 'action', type: 'string', description: '"write" or "read".' },
    ],
    sampleInput: 'return {\n  tag: "LineSpeed",\n  dataType: "float32",\n  payload: 42.5\n};',
    sampleOutput: '{\n  "payload": "00002A42",\n  "topic": "ethernet ip server/LineSpeed",\n  "protocol": "ethernet ip server",\n  "action": "write",\n  "tag": "LineSpeed",\n  "bytes": 4\n}',
    troubleshooting: [
      'CIP status 0x04 on Read: The tag has not been written or seeded yet (server starts empty with no fake tags).',
      'Standard port is 44818 (unprivileged).',
    ],
    tips: ['Pairs directly with the built-in ethernet ip and cip client nodes.'],
  },
  'cip server': {
    summary: 'Pure Node.js CIP Explicit Messaging Server over EtherNet/IP TCP. Handles Get/Set Attribute Single (0x0E / 0x10) by Class/Instance/Attribute as well as Tag Read/Write (0x4C / 0x4D).',
    inputs: [
      { name: 'classId', type: 'number', description: 'CIP Class ID (or use msg.tag for tag mode).' },
      { name: 'instanceId', type: 'number', description: 'CIP Instance ID (default: 1).' },
      { name: 'attributeId', type: 'number', description: 'CIP Attribute ID (default: 0).' },
      { name: 'payload / value', type: 'number | Buffer | string', description: 'Value bytes to seed.' },
      { name: 'dataType', type: 'string', description: 'uint16 | int16 | uint32 | float32 | hex | utf8.' },
    ],
    outputs: [
      { name: 'payload', type: 'string', description: 'Hex bytes written/read.' },
      { name: 'classId', type: 'number', description: 'CIP Class ID (explicit mode).' },
      { name: 'instanceId', type: 'number', description: 'CIP Instance ID.' },
      { name: 'attributeId', type: 'number', description: 'CIP Attribute ID.' },
    ],
    sampleInput: 'return {\n  classId: 4,\n  instanceId: 100,\n  attributeId: 3,\n  dataType: "uint16",\n  payload: 99\n};',
    sampleOutput: '{\n  "payload": "6300",\n  "topic": "cip server/4:100:3",\n  "protocol": "cip server",\n  "action": "write",\n  "classId": 4,\n  "instanceId": 100,\n  "attributeId": 3\n}',
    troubleshooting: [
      'CIP status 0x05 on Get_Attribute_Single: Seed or write that Class:Instance:Attribute first.',
    ],
    tips: ['Shares the exact ODVA encapsulation engine with ethernet ip server.'],
  },
  'coap server': {
    summary: 'Pure Node.js RFC 7252 CoAP UDP Server. Serves GET (2.05/4.04), POST (2.01/2.04), PUT (2.01/2.04), and DELETE (2.02/4.04) over a live resource map (up to 1024 paths).',
    inputs: [
      { name: 'path / topic', type: 'string', description: 'Resource path (e.g. "/sensors/temp").' },
      { name: 'payload', type: 'string | object | Buffer', description: 'Resource value to publish for client GET requests.' },
      { name: 'contentFormat', type: 'number', description: 'Optional CoAP Content-Format (e.g. 50 for JSON, 0 for plain text).' },
    ],
    outputs: [
      { name: 'payload', type: 'string | object | boolean | null', description: 'Decoded request body (JSON auto-parsed when Content-Format is 50).' },
      { name: 'topic', type: 'string', description: 'Requested URI path.' },
      { name: 'method', type: 'string', description: 'GET, POST, PUT, or DELETE.' },
      { name: 'statusCode', type: 'string', description: 'CoAP response code (e.g. "2.01", "2.04", "2.05", "4.04").' },
    ],
    sampleInput: 'return {\n  path: "/sensors/temp",\n  contentFormat: 50,\n  payload: { value: 24.5, unit: "C" }\n};',
    sampleOutput: '{\n  "payload": { "value": 24.5, "unit": "C" },\n  "topic": "/sensors/temp",\n  "protocol": "coap-server",\n  "method": "PUT",\n  "statusCode": "2.01"\n}',
    troubleshooting: [
      '4.04 Not Found on GET: Create the resource first via PUT/POST or by sending an incoming msg to this node.',
      'Standard CoAP UDP port is 5683.',
    ],
    tips: ['Zero extra packages needed — works directly with the built-in coap client node.'],
  },
  'canbus server': {
    summary: 'CANbus TCP SLCAN Server (pure Node.js) with optional Linux SocketCAN driver mode. Emits decoded incoming frames and broadcasts outgoing msg frames to all connected SLCAN clients.',
    inputs: [
      { name: 'canId / id', type: 'string', description: 'Hex CAN Frame ID to broadcast (e.g. "123").' },
      { name: 'payload', type: 'string | number[] | Buffer', description: 'Up to 8 bytes (hex string or byte array).' },
      { name: 'extended', type: 'boolean', description: 'Set true for 29-bit extended frame IDs.' },
    ],
    outputs: [
      { name: 'payload', type: 'object', description: '{ id, extended, data, bytes } for each received CAN frame.' },
      { name: 'topic', type: 'string', description: '"canbus server/0x<ID>".' },
    ],
    sampleInput: 'return {\n  canId: "123",\n  payload: "DEADBEEF"\n};',
    sampleOutput: '{\n  "payload": { "id": "0x123", "extended": false, "data": "DEADBEEF", "bytes": [222, 173, 190, 239] },\n  "topic": "canbus server/0x123"\n}',
    troubleshooting: [
      'SocketCAN mode says "install socketcan": Requires Linux with socketcan installed in NodeSyntaX/nodes.',
      'TCP SLCAN mode works on Windows, macOS, and Linux with zero extra installs.',
    ],
    tips: ['Pairs cleanly with the built-in canbus node in tcp-slcan mode.'],
  },
  'canopen server': {
    summary: 'CANopen SDO Server over TCP SLCAN (pure Node.js) with a live Object Dictionary. Responds to SDO upload (0x40) and download (0x2F/0x2B/0x23) requests on COB-ID 0x600+nodeId → 0x580+nodeId.',
    inputs: [
      { name: 'index', type: 'string', description: 'Hex Object Dictionary index (e.g. "1000").' },
      { name: 'subindex', type: 'number', description: 'Subindex (0–255, default: 0).' },
      { name: 'payload / value', type: 'number | Buffer | string', description: 'Value to seed in the Object Dictionary.' },
      { name: 'dataType', type: 'string', description: 'uint8 | uint16 | uint32 | int16 | int32 | float32 | hex.' },
    ],
    outputs: [
      { name: 'payload', type: 'string', description: 'Hex value written/read.' },
      { name: 'index', type: 'string', description: 'Hex OD index (e.g. "0x1000").' },
      { name: 'subindex', type: 'number', description: 'OD subindex.' },
      { name: 'action', type: 'string', description: '"write" or "read".' },
    ],
    sampleInput: 'return {\n  index: "2000",\n  subindex: 0,\n  dataType: "uint32",\n  payload: 123456\n};',
    sampleOutput: '{\n  "payload": "40E20100",\n  "topic": "canopen/0x2000/0",\n  "protocol": "canopen-server",\n  "action": "write",\n  "index": "0x2000",\n  "subindex": 0\n}',
    troubleshooting: [
      'Abort code 0x06020000: Object index/subindex does not exist yet in the dictionary — seed it or write it first.',
      'Ensure Node ID (1–127) matches the CANopen client node.',
    ],
    tips: ['Zero extra packages needed in TCP SLCAN mode; optional SocketCAN supported on Linux.'],
  },
  'profinet server': {
    summary: 'PROFINET UDP listener (built-in, standard port 34964) with optional profinet/node-profinet driver support. Emits incoming packets and supports sending raw replies or seeding slot/subslot buffers.',
    inputs: [
      { name: 'ip / host', type: 'string', description: 'Optional destination IP for sending a UDP reply.' },
      { name: 'port', type: 'number', description: 'Optional destination UDP port.' },
      { name: 'slot / subslot', type: 'number', description: 'If no IP/port is given, seeds internal slot:subslot buffer.' },
      { name: 'payload', type: 'string | Buffer', description: 'Hex string or Buffer payload.' },
    ],
    outputs: [
      { name: 'payload', type: 'string', description: 'Hex-encoded received UDP packet.' },
      { name: 'raw', type: 'Buffer', description: 'Raw packet Buffer.' },
      { name: 'ip', type: 'string', description: 'Sender IP address.' },
      { name: 'port', type: 'number', description: 'Sender UDP port.' },
    ],
    sampleInput: 'return {\n  ip: "127.0.0.1",\n  port: 34964,\n  payload: "01020304"\n};',
    sampleOutput: '{\n  "payload": "01020304",\n  "topic": "profinet/127.0.0.1:51234",\n  "protocol": "profinet-server",\n  "driver": "udp-native"\n}',
    troubleshooting: [
      'Full cyclic RT/IRT PROFINET IO requires specialized hardware or an external driver (node-profinet).',
      'Standard UDP listening works immediately with zero extra installs.',
    ],
    tips: ['Use port 34964 for DCE-RPC/PROFINET discovery testing.'],
  },
  'profibus server': {
    summary: 'PROFIBUS DP Slave listener over RS-485 serial. Dynamically loads profibus or serialport from NodeSyntaX/nodes when installed.',
    inputs: [
      { name: 'payload', type: 'string | Buffer', description: 'Raw hex string or Buffer bytes to write to the RS-485 serial line.' },
    ],
    outputs: [
      { name: 'payload', type: 'string', description: 'Hex-encoded bytes received on the RS-485 bus.' },
      { name: 'raw', type: 'Buffer', description: 'Raw Buffer.' },
      { name: 'stationAddress', type: 'number', description: 'Configured station address.' },
    ],
    sampleInput: 'return { payload: "100202000416" };',
    sampleOutput: '{\n  "payload": "100202000416",\n  "topic": "profibus/COM4",\n  "protocol": "profibus-server",\n  "stationAddress": 2\n}',
    troubleshooting: [
      'Status "install profibus/serialport": Run npm install profibus serialport inside NodeSyntaX/nodes and click Restart.',
      'Check RS-485 baud rate, even parity, termination resistors, and station address.',
    ],
    tips: ['Requires an RS-485 adapter connected to the machine running NodeSyntaX.'],
  },
  'ethercat server': {
    summary: 'EtherCAT SubDevice/Slave stub. Requires the optional native node-ethercat or soem driver installed in NodeSyntaX/nodes plus OS raw-socket privileges.',
    inputs: [
      { name: 'payload', type: 'Buffer | string', description: 'Process data payload (when driver is installed).' },
    ],
    outputs: [
      { name: 'payload', type: 'Buffer | string', description: 'Received process data (when driver is installed).' },
    ],
    sampleInput: 'return { payload: "0001" };',
    sampleOutput: '{\n  "payload": "0001",\n  "protocol": "ethercat-server"\n}',
    troubleshooting: [
      'Status "install node-ethercat": Native EtherCAT requires installing node-ethercat or soem inside NodeSyntaX/nodes.',
      'Raw Ethernet access requires Linux root / CAP_NET_RAW or Npcap on Windows.',
    ],
    tips: ['Use a dedicated NIC interface (not your main internet adapter) for real-time EtherCAT hardware.'],
  },
};


