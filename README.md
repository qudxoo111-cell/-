# 디자인숲 홈페이지

GitHub Pages에 바로 올려서 사용할 수 있는 단일 HTML 홈페이지입니다.

## 사용 방법
1. GitHub에서 새 Repository 생성
2. `index.html` 파일 업로드
3. Settings → Pages
4. Branch를 `main` / root로 설정
5. Save

주의: 현재 관리자 업로드/상담 내역은 브라우저 localStorage 방식입니다. 실제 서버 저장형 관리자 페이지가 필요하면 DB 연동 개발이 필요합니다.

## 인테리어 정보 게시판
`posts/` 폴더에 `글주소.md` 파일을 올리면 `/info/글주소.html` 페이지와 사이트맵, 첫 화면 최신 글 3개가 자동으로 만들어집니다.
파일 맨 위에 아래처럼 적고, 그 밑에 본문을 씁니다. (`## 소제목`, `- 목록` 사용 가능, `draft: true`를 넣으면 공개되지 않음)

```
---
title: 글 제목
date: 2026-12-30
desc: 검색 결과에 보일 한두 문장 소개
image: https://사진주소 (없으면 생략)
---
```
