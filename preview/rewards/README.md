# Roots 보상 맵 확인

기준: roots_safe_current_20261204_1129.zip. 구형 자산 47개와 전용 액터 5개가 정리된 상태입니다.

```bash
cd ~/Projects/roots
npm run preview:rewards
```

http://localhost:3001 에서 0–500일·아침/저녁·두 캐릭터와 맵 아이템을 확인합니다. “실제 앱 화면” 탭은 운영 홈과 같은 맵·진행바·캐릭터를 사용합니다. 안내 버튼도 실제 앱의 팝업을 표시하며 기록이나 보상을 저장하지 않습니다.

맵 안의 상황 안내와 날짜는 제거했습니다. 진행바 오른쪽에는 단계 진행 수치와, 둥근 테두리 안의 성경책 이모티콘(📖)·누적일 숫자를 표시합니다. `일째`는 화면에 표시하지 않습니다.

301–500일은 하나의 여정입니다. 400일에는 기존 배지를 받고 계속 진행하며 500일에 완료됩니다. 501일부터 다음 여정 준비 카드가 표시되고 지난 맵은 유지됩니다.

승인된 걷기·듣기 시트는 2172×724px이고, 나머지 새 행동 시트는 1152×192px입니다. 실제 앱과 미리보기가 같은 동작 모델과 렌더러를 사용합니다. 정원 물주기는 원래 프레임 속도로 두 번(3.36초) 재생하며, 나머지 행동은 한 번 재생합니다. 걷기 이동 시간은 유지합니다. 물주기에는 노즐 위치에 맞춘 픽셀 물줄기·물방울 효과를 더했고, 일시정지·속도·프레임 선택이 시트와 함께 적용됩니다. 기존 WebP 및 캐릭터 기본형·크기는 그대로 유지합니다.

```bash
npm run map:audit:preview
node scripts/audit-reward-integration.cjs
node scripts/audit-galilee-receipts.cjs
node scripts/audit-reward-safety.cjs
npm run build
```

패치를 병합한 뒤 구형 자산 정리는 아래 순서로 합니다. 검사에 실패하면 파일은 삭제되지 않습니다.

```bash
node scripts/cleanup-reward-assets.mjs --check
node scripts/cleanup-reward-assets.mjs --apply
```

삭제 대상은 최신 0916 ZIP의 SHA256과 일치하는 구형 이미지 47개 및 전용 액터 5개입니다. 승인된 새 시트, 기본형 원본, 2027 배지와 미적용 1월 챌린지 배지는 보존합니다.

최초 0–500일 통합 작업의 운영 반영 시 Supabase의 번호 파일 186_galilee_reward_presentations_2_2.sql을 실행합니다. 이 파일은 묵상 후 안내·동작 표시를 500일까지 연결하며 누적일 계산과 배지·하트 지급 함수는 바꾸지 않습니다.

휴대폰 확인은 맥북과 같은 Wi-Fi에서 다음 명령으로 열고, 휴대폰 브라우저에 http://맥북IP:3001 을 입력합니다.

```bash
npm run preview:rewards -- --hostname 0.0.0.0 --port 3001
```

이번 물주기 보완은 fix/garden-water-visibility 브랜치에서 확인합니다. 추가 SQL 실행이나 이미지 정리는 필요하지 않습니다. main 병합·푸시 및 실제 기기별 검토는 별도로 진행합니다.
