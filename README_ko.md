# cli-discord-all

Discord Bot API를 CLI로 탐색하고 호출할 수 있는 Node.js CLI입니다.

기존 Discord CLI들이 보통 봇 스캐폴딩, 특정 워크플로우, 일부 기능에 집중하는 것과 달리, `cli-discord-all`은 폭넓은 endpoint reference를 바탕으로 다양한 Discord Bot API 경로를 한 CLI에서 탐색하고 확인하고 호출하는 데 초점을 둡니다.

`discord-cli`는 다음 흐름에 맞춰 사용할 수 있습니다.

1. `list`로 엔드포인트를 찾기
2. `show`로 메타데이터 확인하기
3. `call`로 실제 Discord API 호출하기

## Install

```bash
npm install -g cli-discord-all
```

Node.js 18 이상이 필요합니다.

## Quick Start

```bash
discord-cli --help
discord-cli list message
discord-cli show message-get-channels-channel-id-messages
```

실제 API 호출 전에는 Bot 토큰을 준비해야 합니다.

```bash
export DISCORD_BOT_TOKEN=your_bot_token
```

예시:

```bash
discord-cli call message-get-channels-channel-id-messages \
  --param channel.id=123456789012345678 \
  --query limit=10
```

메시지 전송:

```bash
discord-cli call message-post-channels-channel-id-messages \
  --param channel.id=123456789012345678 \
  --body content="hello from cli-discord-all"
```

## Commands

### `discord-cli list [query]`

엔드포인트 목록을 조회합니다.

```bash
discord-cli list
discord-cli list thread
discord-cli list permissions
```

### `discord-cli show <endpoint-id>`

특정 엔드포인트의 메타데이터를 JSON으로 출력합니다.

```bash
discord-cli show message-get-channels-channel-id-messages
```

출력에는 보통 다음 정보가 포함됩니다.

- endpoint id
- category
- method
- path
- description
- permissions
- triggers
- discord.js 대응 메서드

### `discord-cli call <endpoint-id> [options]`

Discord API 엔드포인트를 실제로 호출합니다.

지원 옵션:

- `--param key=value`: path parameter 치환
- `--query key=value`: querystring 추가
- `--body key=value`: JSON body 필드 추가
- `--body-json '<json>'`: 전체 body를 JSON 문자열로 지정
- `--token <token>`: `DISCORD_BOT_TOKEN` 대신 사용할 토큰
- `--reason <text>`: `X-Audit-Log-Reason` 헤더 값
- `--raw`: 응답 body를 가공 없이 출력

예시:

```bash
discord-cli call message-get-channels-channel-id-messages \
  --param channel.id=123456789012345678 \
  --query limit=5
```

```bash
discord-cli call message-post-channels-channel-id-messages \
  --param channel.id=123456789012345678 \
  --body content="hello"
```

```bash
discord-cli call message-post-channels-channel-id-messages \
  --param channel.id=123456789012345678 \
  --body-json '{"content":"hello","tts":false}'
```

## Argument Rules

- `true`, `false`, `null`은 각각 boolean/null로 변환됩니다.
- 정수/실수 문자열은 number로 변환됩니다.
- `{...}` 또는 `[...]` 형태 값은 JSON으로 파싱을 시도합니다.
- 중첩 필드는 dotted notation을 사용합니다.

예시:

```bash
discord-cli call message-post-channels-channel-id-messages \
  --param channel.id=123456789012345678 \
  --body-json '{"embeds":[{"title":"hello"}]}'
```

복잡한 payload는 `--body-json` 사용을 권장합니다.

## Output

- `list`: plain text
- `show`: pretty JSON
- `call`: pretty JSON
- `call --raw`: raw response body

`call` 기본 출력 예시:

```json
{
  "ok": true,
  "status": 200,
  "statusText": "OK",
  "endpoint": {
    "id": "message-get-channels-channel-id-messages",
    "method": "GET",
    "path": "/channels/{channel.id}/messages"
  },
  "request": {
    "url": "https://discord.com/api/v10/channels/123/messages?limit=10"
  },
  "response": []
}
```

## Agent-Friendly Metadata

이 패키지에는 CLI 구조를 설명하는 `discord_cli_schema.json`이 포함되어 있습니다.

이 파일은 실행용이 아니라 설명용 메타데이터이며, 다음 정보를 담고 있습니다.

- 명령 목록
- 각 명령의 positionals/options
- 출력 포맷
- 인증 규칙
- 인자 파싱 규칙

에이전트나 툴링이 `discord-cli`의 구조를 파악하는 데 사용할 수 있습니다.

## Package Contents

배포 패키지에는 다음 파일이 포함됩니다.

- `bin/discord-cli.js`
- `discord_bot_api_reference.json`
- `discord_cli_schema.json`

`discord_bot_api_reference.json`은 실제 endpoint 탐색과 호출을 위한 데이터 소스이고, `discord_cli_schema.json`은 CLI 구조 설명용 파일입니다.

## Development

로컬 실행:

```bash
node ./bin/discord-cli.js --help
node ./bin/discord-cli.js list message
```

`nvm`을 사용하는 경우:

```bash
source ~/.nvm/nvm.sh
node ./bin/discord-cli.js --help
```

패키징 확인:

```bash
npm pack --dry-run
```

## Notes

- Discord API rate limit은 Discord 정책을 따릅니다.
- Bot 토큰은 안전하게 관리해야 합니다.
- Audit log reason이 필요한 작업은 `--reason`을 사용할 수 있습니다.

## License

MIT
