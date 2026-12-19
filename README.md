# QR Lens

서비스: https://muddy-limit-d960.sskim4912.workers.dev/

GitHub: https://github.com/sskim4912/qr-lens

Cloudflare Workers 대시보드에서 `dist` 폴더를 직접 업로드하여 배포했습니다. 공개 주소에서 브라우저 QR 인식 테스트를 통과했고 HTML, JavaScript, CSS, 아이콘이 로컬 빌드와 일치함을 확인했습니다. 현재 GitHub와 Cloudflare의 자동 배포 연결은 설정되지 않았습니다. 아래 수동 배포 워크플로를 사용하려면 저장소에 Cloudflare secrets를 추가해야 합니다.

한국어 QR 코드 인식 웹앱. 카메라 실시간 스캔, 이미지 선택·드래그, 결과 복사와 HTTP(S) 링크 열기를 지원합니다. 이미지와 결과는 브라우저 메모리에서만 처리하며 서버 전송이나 영구 저장을 하지 않습니다.

## 로컬 실행

Node.js 22.12 이상 권장.

```sh
npm ci
npm run dev
```

카메라는 HTTPS 또는 localhost에서 사용할 수 있습니다. 권한을 허용한 뒤 시작 버튼을 누르면 인식 성공 후에도 계속 스캔합니다. 새로운 코드가 보이면 최신 결과로 갱신하고, 같은 코드가 계속 보이는 동안에는 중복 갱신하지 않습니다. 코드가 1초 이상 보이지 않았다가 다시 나타나면 같은 코드도 다시 인식합니다. 이미지 업로드 탭으로 전환하거나 중지 버튼을 누르면 카메라를 종료합니다. 페이지가 숨겨지면 일시 중지하고, 다시 보이면 사용 중이던 카메라를 재시작합니다. 브라우저나 OS가 백그라운드·화면 잠금 상태에서 카메라 실행을 제한하므로 화면을 켜둔 상태에서 사용하세요. 사진은 20MB, 6400만 화소 이하로 제한됩니다. 한 프레임에서 QR 코드 하나를 읽습니다.

구현은 HTML/CSS와 JavaScript(Vite 빌드)로 구성됩니다. `getUserMedia`로 카메라 영상을 받아 `<video>`에 표시하고, `requestAnimationFrame` 루프에서 최소 180ms 간격으로 프레임을 Canvas에 그립니다. Canvas의 픽셀 배열을 jsQR에 전달해 QR 내용을 해석합니다. 이미지 파일도 같은 인식 함수를 사용합니다. 별도 인식 서버나 외부 CDN 없이 사용자의 브라우저에서 처리합니다.

## 검증

```sh
npm run build
npm run preview -- --port 4173
# 별도 터미널, Microsoft Edge가 설치된 환경
npm test
```

Playwright로 실제 QR 이미지(URL, 한국어, 위험한 프로토콜, HTML 문자열), 초기화, 잘못된 이미지, QR 없는 이미지, 권한 거부와 모바일 너비를 검사합니다. 실제 기기의 카메라 촬영은 배포 후 별도 확인이 필요합니다.

## Cloudflare Workers 배포

Cloudflare 공식 정적 파일 배포 문서: https://developers.cloudflare.com/workers/static-assets/

```sh
npx wrangler login
npm run deploy
```

계정 선택이 필요한 경우 `CLOUDFLARE_ACCOUNT_ID` 환경변수를 지정합니다. 서비스 이름은 `wrangler.jsonc`의 `name`으로 설정합니다. 배포가 성공하면 Wrangler가 실제 HTTPS 주소를 출력합니다.

## GitHub 및 자동 배포

이 폴더를 GitHub 저장소에 업로드하세요. 포함된 GitHub Actions는 main 브랜치 변경 시 빌드와 브라우저 테스트를 수행합니다. Cloudflare 자동 배포는 수동 실행 워크플로를 제공합니다.

저장소 Settings → Secrets and variables → Actions에 다음 secrets가 있어야 합니다.

- `CLOUDFLARE_API_TOKEN`: 해당 계정의 Workers Scripts 편집 권한을 가진 토큰
- `CLOUDFLARE_ACCOUNT_ID`: 배포할 계정 ID

Actions → Deploy to Cloudflare → Run workflow로 배포할 수 있습니다. 인증 정보는 소스에 넣지 마세요.

## 구성

Vite, jsQR(Apache-2.0), Cloudflare Workers 정적 파일. 런타임 외부 CDN 의존성 없음. CSP, 카메라 권한 정책과 MIME 스니핑 방지 헤더를 포함합니다. `_headers`는 Cloudflare용이므로 다른 호스팅을 이용할 때는 별도로 설정해야 합니다.
