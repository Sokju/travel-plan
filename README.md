# Sydney 2026 가족여행

기존 화면에서 일자 편집을 누르면 날짜, 제목, 우천 대안, 일몰과 월출을 바꿀 수 있습니다. 날짜는 6일 순서를 유지합니다. 개별 일정에서는 Google Maps의 공유 → 링크 복사로 가져온 주소를 붙여 넣으세요. 위로, 아래로, 복사본 추가는 입력한 내용을 즉시 반영합니다. 날짜를 바꾸고 저장하면 다른 날로 이동합니다.

## 저장 방식

- index.html을 직접 열거나 정적 호스팅하면 브라우저에만 저장됩니다. 같은 출처의 이전 syd26-v1 데이터는 처음 열 때 변환됩니다. 공개 저장소와 정적 호스팅에는 기본 숙소와 일정이 노출될 수 있습니다.
- FastAPI로 열면 SQLite에 저장됩니다. 최초 실행 시에만 itinerary.js의 기본 일정이 등록됩니다. 이전 PC 또는 다른 주소의 브라우저 저장본은 자동 업로드되지 않습니다.
- 다시 열거나 화면으로 돌아올 때 서버를 조회합니다. 인터넷이 끊기면 기기에 보관한 일정을 사용합니다. 대기 중인 변경은 재연결하거나 다시 열 때 전송합니다. 같은 브라우저에서는 한 탭에서 편집하세요.
- 두 기기가 같은 버전을 편집하면 나중에 저장한 쪽에서 충돌 해결을 선택합니다. 서버 또는 기기의 **6일 전체**를 선택하므로 양쪽 변경이 필요하면 먼저 별도로 기록하세요.
- iPhone은 Safari에서 공유 → 홈 화면에 추가 후 온라인에서 한 번 열고 오프라인 조회를 확인하세요. 지도와 교통 링크는 인터넷이 필요합니다. 개인 기기에서만 사용하세요. 하단 삭제 버튼은 현재 기기의 여행 데이터와 화면 캐시를 지웁니다. 브라우저의 인증 기록은 별도입니다.

## 로컬 실행 및 테스트

Python 3.12 기준입니다. 인증은 nginx에서 수행하므로 개발 서버는 로컬에서만 실행하세요.

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt httpx==0.28.1
.venv/bin/python -m unittest -v
.venv/bin/uvicorn server:app --host 127.0.0.1 --port 8000
```

http://localhost:8000/ 에서 확인합니다. 로컬 DB는 data/plan.db 입니다. 정적 파일을 변경할 때 sw.js의 캐시 번호를 올리세요.

## Oracle Cloud VM 배포 절차

두 저장소의 변경본이 VM에 있고 obsidian-livesync의 기존 인증서와 환경 설정이 준비된 상태를 전제로 합니다. VM의 Compose 및 nginx 설정이 저장소와 다른 경우 기존 설정을 먼저 병합하세요. nginx 재생성 중 LiveSync 연결이 잠시 끊길 수 있습니다.

1. obsidian-livesync에서 전용 인증 파일을 준비합니다. 기존 파일이 있으면 계정 추가 시 -c 옵션을 빼세요. 비밀번호는 대화식으로 입력합니다. nginx 컨테이너가 파일을 읽을 수 있도록 합니다.

```sh
mkdir -p nginx/auth
chmod 711 nginx/auth
htpasswd -cB nginx/auth/travel.htpasswd family
chmod 644 nginx/auth/travel.htpasswd
docker compose config -q
docker compose run --rm --no-deps nginx nginx -t
docker compose up -d --no-deps nginx
```

2. travel-plan에서 실행합니다. 앞 단계에서 만든 travel-proxy 네트워크를 사용하며 호스트 포트는 열지 않습니다.

```sh
docker compose up -d --build
docker compose ps
```

3. https://anonbot.duckdns.org/travel/ 에서 인증, 모바일 저장, PC 새로고침과 기존 Obsidian 동기화를 확인합니다. 여행 페이지와 API 모두 인증이 필요합니다. 계정별 권한 구분 없이 모두 편집할 수 있습니다.

## 백업과 복구

travel-plan에서 ./backup.sh 를 실행하면 SQLite 스냅샷을 backups/에 저장하고 최근 7개를 보관합니다. VM에서 매일 실행하려면 crontab에 실제 절대 경로를 넣어 아래와 같이 등록하세요. 시간은 VM 기준입니다.

```cron
15 2 * * * /absolute/path/travel-plan/backup.sh
```

복구 전 모든 기기의 편집을 멈추고 현재 DB를 백업하세요. 아래는 선택한 백업을 컨테이너 볼륨에 복구하는 예입니다. Docker Compose의 down -v는 데이터 볼륨을 삭제하므로 사용하지 마세요.

```sh
docker compose stop travel-plan
docker compose run --rm -T --no-deps travel-plan python -c '
import sqlite3, sys
src = sqlite3.connect(":memory:")
src.deserialize(sys.stdin.buffer.read())
assert src.execute("pragma integrity_check").fetchone() == ("ok",)
assert src.execute("select body from plan where id=1").fetchone()
src.backup(sqlite3.connect("data/plan.db"))
' < backups/plan-YYYYMMDD-HHMMSS.db
docker compose up -d travel-plan
```
