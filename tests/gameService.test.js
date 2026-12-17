import test from "node:test";
import assert from "node:assert/strict";
import {
  getHotGames, getNewGames, getUpcomingGames, getGamesByPrice,
  getGenreGames, getDiscountGames, getSearchGames, getGameSuggestions,
} from "../src/services/gameService.js";

// 공통 테스트 데이터
const game = { appId: 400, gameName: "Portal", capsuleImage: "portal.jpg" };
const page = { items: [game], totalCount: 1, page: 1, pageSize: 10 };

// 백엔드 API 응답 재현
function mockApi(t, data, status = 200) {
  const requests = [];

  t.mock.method(globalThis, "fetch", async (path, options) => {
    requests.push(new URL(path, "http://localhost"));
    options?.signal?.throwIfAborted();
    return Response.json(data, { status });
  });

  return requests;
}

// 인기 게임 순위 계산
test("Hot game rank", async (t) => {
  // given
  const calls = mockApi(t, { ...page, page: 2, totalCount: 11 });

  // when
  const result = await getHotGames({ platform: "linux", page: 2 });

  // then
  assert.equal(calls[0].pathname, "/api/games/hot");
  assert.equal(calls[0].searchParams.get("platform"), "linux");
  assert.equal(calls[0].searchParams.get("page"), "2");
  assert.equal(result.items[0].rank, 11);
  assert.equal(result.totalCount, 11);
});

// 신규 게임 조회
test("New releases", async (t) => {
  // given
  const calls = mockApi(t, {
    ...page,
    items: [{ ...game, relDate: "10 Oct, 2007" }]
  });

  // when
  const result = await getNewGames();

  // then
  assert.equal(calls[0].pathname, "/api/games/new");
  assert.equal(calls[0].searchParams.get("sort"), "released_desc");
  assert.equal(result.items[0].releaseDate, "10 Oct, 2007");
});

// 출시일 미정 처리
test("Unknown release date", async (t) => {
  // given
  const calls = mockApi(t, page);

  // when
  const result = await getUpcomingGames();

  // then
  assert.equal(calls[0].pathname, "/api/games/upcoming");
  assert.equal(calls[0].searchParams.get("sort"), "released_asc");
  assert.equal(result.items[0].releaseDate, "출시일 미정");
});

// 무료 및 유료 게임 조회
for (const isFree of [true, false]) {
  test(isFree ? "Free games" : "Paid games", async (t) => {
    // given
    const price = isFree
      ? null
      : { priceAvailable: true, finalFormatted: "₩ 1,000" };

    const calls = mockApi(t, {
      ...page,
      items: [{ ...game, isFree, price }]
    });

    // when
    const result = await getGamesByPrice({ isFree });

    // then
    assert.equal(calls[0].searchParams.get("isFree"), String(isFree));
    assert.equal(result.items[0].priceText, isFree ? "무료" : "₩ 1,000");
  });
}

// 장르 필터
test("Genre filter", async (t) => {
  // given
  const calls = mockApi(t, { ...page, items: [], totalCount: 0 });

  // when
  const result = await getGenreGames({
    genre: "Action",
    platform: "mac"
  });

  // then
  assert.equal(calls[0].pathname, "/api/games/by-genre");
  assert.equal(calls[0].searchParams.get("genre"), "Action");
  assert.equal(calls[0].searchParams.get("platform"), "mac");
  assert.deepEqual(result, { items: [], totalCount: 0 });
});

// 할인율 표시
test("Discount rate", async (t) => {
  // given
  const calls = mockApi(t, {
    ...page,
    items: [{ ...game, price: { discountPercent: 75 } }]
  });

  // when
  const result = await getDiscountGames();

  // then
  assert.equal(calls[0].searchParams.get("sort"), "discount_desc");
  assert.equal(result.items[0].discountPercent, 75);
});

// 기본 검색 정렬
test("Search defaults", async (t) => {
  // given
  const calls = mockApi(t, page);

  // when
  const result = await getSearchGames({ q: "Portal" });

  // then
  assert.equal(calls[0].pathname, "/api/games/search");
  assert.equal(calls[0].searchParams.get("sort"), "recommendations_desc");
  assert.equal(result.items[0].title, "Portal");
  assert.equal(result.items[0].image, "portal.jpg");
});

// 검색 조건 변경
test("Search options", async (t) => {
  // given
  const calls = mockApi(t, page);

  // when
  await getSearchGames({
    q: "A & B",
    sort: "title_asc",
    page: 3,
    pageSize: 5
  });

  // then
  assert.deepEqual(Object.fromEntries(calls[0].searchParams), {
    q: "A & B",
    sort: "title_asc",
    page: "3",
    pageSize: "5"
  });
});

// 검색 자동완성
test("Search suggestions", async (t) => {
  // given
  const items = [
    { appId: 400, gameName: "Portal", image: "portal.jpg" }
  ];

  const calls = mockApi(t, items);

  // 한 글자 입력 시 요청하지 않음
  assert.deepEqual(await getGameSuggestions({ q: " P " }), []);
  assert.equal(calls.length, 0);

  // 두 글자 입력 시 자동완성 요청
  assert.deepEqual(await getGameSuggestions({ q: " Po " }), items);
  assert.equal(calls[0].pathname, "/api/games/suggestions");
  assert.equal(calls[0].searchParams.get("q"), "Po");
});

// 요청 취소 처리
test("Request cancelled", async (t) => {
  // given
  mockApi(t, page);
  const controller = new AbortController();
  controller.abort();

  // when & then
  await assert.rejects(
    getHotGames({ signal: controller.signal }),
    { name: "AbortError" }
  );
});

// 서버 오류 처리
test("Search error", async (t) => {
  // given
  mockApi(t, {}, 500);

  // when & then
  await assert.rejects(
    getSearchGames({ q: "Portal" }),
    /게임 검색 결과/
  );
});