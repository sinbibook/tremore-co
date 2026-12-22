(function (global) {
  'use strict';

  // totalRoomCount 한글 변환 테이블 (값 1 이상인 항목만 나열)
  var ROOM_COUNT_LABELS = {
    bedroom: '침대룸',
    bathroom: '화장실',
    livingRoom: '거실',
    ondol: '온돌룸',
    kitchen: '주방'
  };

  // roomStructures[0] + "/ " + totalRoomCount 값≥1 항목 한글 나열
  // 예) "원룸형/ 침대룸 화장실 주방"
  function buildRoomStructure(room) {
    if (!room) return '';
    var structures = room.roomStructures || [];
    var base = structures.length ? structures[0] : '';
    var counts = room.totalRoomCount || {};
    var labels = [];
    Object.keys(ROOM_COUNT_LABELS).forEach(function (key) {
      if (counts[key] >= 1) labels.push(ROOM_COUNT_LABELS[key]);
    });
    if (base && labels.length) return base + '/ ' + labels.join(' ');
    return base || labels.join(' ');
  }

  // ── 랜딩 진입 판단 ─────────────────────────────────────────
  // index.html 진입을 landing.html 로 돌려야 하면 true. 쿼리 파라미터 없이 "어디서 왔는지(referrer)" 로 가른다.
  //   - 어드민 프리뷰 iframe → false (운영자가 "홈" 탭을 직접 볼 수 있어야 한다)
  //   - pages.landing.sections[0].enabled !== true → false (명시적으로 켠 경우만. 어드민 저장 시
  //     undefined 는 JSON 에서 키째 빠지므로, 누락을 '켜짐' 으로 보면 랜딩을 안 쓰는 숙소가 튕긴다)
  //   - 같은 사이트 안에서 넘어옴 → false (헤더 로고·메뉴, 랜딩의 자기 자신 카드)
  //   - 랜딩 카드에 등록된 연결 숙소 도메인에서 넘어옴 → false (그 숙소 랜딩의 카드를 눌러 온 경우)
  //   - 그 외(주소 직접 입력·즐겨찾기·검색/외부 링크) → true
  function shouldEnterLanding(landingPage) {
    if (window.top !== window.self) return false;

    var section = landingPage && landingPage.sections && landingPage.sections[0];
    if (!section || section.enabled !== true) return false;

    return !isFromSameSite() && !isFromAdminPreview() && !isFromLinkedProperty(section);
  }

  function getReferrerUrl() {
    try {
      return document.referrer ? new URL(document.referrer) : null;
    } catch (e) {
      return null;
    }
  }

  function isFromSameSite() {
    var ref = getReferrerUrl();
    return !!ref && ref.origin === window.location.origin;
  }

  // 어드민 미리보기 사이트(템플릿 미리보기)의 랜딩 카드를 눌러 온 경우.
  // 미리보기에서도 카드는 실제 사이트 랜딩처럼 그 숙소 홈으로 가야 하므로 랜딩을 건너뛴다.
  function isFromAdminPreview() {
    var ref = getReferrerUrl();
    return !!ref && normalizeHost(ref.host) === 'sinbibook.github.io';
  }

  // 크로스 도메인 referrer 는 브라우저 기본 정책상 origin 만 오므로 호스트로만 비교한다 (www. 유무는 무시).
  function isFromLinkedProperty(section) {
    var ref = getReferrerUrl();
    if (!ref) return false;

    var refHost = normalizeHost(ref.host);
    return ((section && section.about) || []).some(function (card) {
      var domain = card && typeof card.domain === 'string' ? card.domain.trim() : '';
      if (!domain) return false;
      try {
        var url = new URL(/^https?:\/\//i.test(domain) ? domain : 'https://' + domain);
        return normalizeHost(url.host) === refHost;
      } catch (e) {
        return false;
      }
    });
  }

  // 랜딩으로 이동을 시작했으면 true. location.replace 는 즉시 페이지를 떠나지 않으므로,
  // 그 사이 다른 매핑(헤더 등)이 끝나며 부르는 __tplReveal 이 index 를 잠깐 드러내지 않게 막는 데 쓴다.
  var leavingToLanding = false;

  function goToLanding() {
    leavingToLanding = true;
    window.location.replace('landing.html');
  }

  function normalizeHost(host) {
    return String(host || '').toLowerCase().replace(/^www\./, '');
  }

  function IndexMapper() {
    BaseDataMapper.call(this);
  }
  IndexMapper.prototype = Object.create(BaseDataMapper.prototype);
  IndexMapper.prototype.constructor = IndexMapper;

  IndexMapper.prototype.mapPage = function () {
    if (this.maybeRedirectToLanding()) return;

    this.mapHeroSlides();
    this.mapPropertyNameEn();
    this.mapPropertyName();
    this.mapRoomPreview();
    this.mapSpecialPreview();
    this.mapFacilityTags();
    this.mapMenuImages();
    this.mapThemes();
    this.refreshSwipers();
  };

  // 루트 가드: 랜딩 진입 대상이면 index.html 진입을 landing.html 로 되돌린다 (판단은 shouldEnterLanding).
  IndexMapper.prototype.maybeRedirectToLanding = function () {
    if (!shouldEnterLanding(this.getPages().landing)) return false;

    goToLanding();
    return true;
  };

  // 동적 슬라이드 주입 후 Swiper 재초기화 (common.js가 빈 wrapper로 먼저 init하므로
  // loop/fade/autoplay가 깨짐 → destroy 후 재생성).
  IndexMapper.prototype.refreshSwipers = function () {
    if (typeof window.initMainSwipers === 'function') {
      window.initMainSwipers();
    }
  };

  // MAPPER: customFields.pages.index.sections[0].hero.images[isSelected]
  // → .main_visual .swiper-wrapper / 슬라이드는 background-image 방식
  IndexMapper.prototype.mapHeroSlides = function () {
    var pages = this.getPages();
    var hero =
      pages.index &&
      pages.index.sections &&
      pages.index.sections[0] &&
      pages.index.sections[0].hero;
    var wrapper = document.querySelector('[data-index-hero-slides]');
    if (!wrapper) return;

    var images = this.getSelectedImages((hero && hero.images) || []);
    wrapper.innerHTML = '';

    if (!images.length) {
      var ph = document.createElement('div');
      ph.className = 'swiper-slide';
      ImageHelpers.applyBackgroundPlaceholder(ph);
      wrapper.appendChild(ph);
      return;
    }

    images.forEach(function (img) {
      var div = document.createElement('div');
      div.className = 'swiper-slide';
      if (img.url) {
        div.style.backgroundImage = 'url(' + img.url + ')';
        div.style.backgroundRepeat = 'no-repeat';
        div.style.backgroundPosition = 'center';
        div.style.backgroundSize = 'cover';
      } else {
        ImageHelpers.applyBackgroundPlaceholder(div);
      }
      wrapper.appendChild(div);
    });
  };

  // MAPPER: property.nameEn → [data-property-name-en] (영문 숙소명)
  IndexMapper.prototype.mapPropertyNameEn = function () {
    var nameEn = this.getPropertyNameEn();
    document.querySelectorAll('[data-property-name-en]').forEach(function (el) {
      el.textContent = nameEn;
    });
  };

  // MAPPER: property.name → [data-property-name] (한글 숙소명)
  IndexMapper.prototype.mapPropertyName = function () {
    var name = this.getPropertyName();
    document.querySelectorAll('[data-property-name]').forEach(function (el) {
      el.textContent = name;
    });
  };

  // MAPPER: customFields.roomtypes[] + rooms[] id 매칭
  // → .main_room .swiper-wrapper
  // 이름 없는 객실타입도 그대로 노출한다 (헤더/nav 메뉴는 빈 항목이 되므로 skip 하지만,
  // 여기는 썸네일이 보이는 슬라이드라 빠지면 개수가 줄어 화살표까지 사라진다)
  // 이미지: roomtypes[i].images(thumbnail) / strong: name / p: roomStructures + totalRoomCount
  IndexMapper.prototype.mapRoomPreview = function () {
    var roomtypes = this.getRoomtypes();
    var rooms = (this.data && this.data.rooms) || [];
    var wrapper = document.querySelector('[data-index-room-slides]');
    if (!wrapper) return;

    wrapper.innerHTML = '';
    if (!roomtypes.length) return;

    var self = this;
    // Room Preview 카드는 groupName 과 무관하게 **항상 전체 객실**을 깐다.
    // 그룹으로 접히는 곳은 헤더 ROOMS 메뉴와 객실 상세 탭뿐이고,
    // 카드는 저마다 자기 객실 상세로 연결한다.
    roomtypes.forEach(function (rt) {
      // 원본이 내려둔 객실은 카드도 내지 않는다 — 그룹도 없고 사진도 없으면 보여줄 게 없다.
      // 크롤러가 이름·사진을 못 읽은 경우는 groupName 이 남아 있어 여기서 걸리지 않는다.
      if (rt && !self.getRoomGroupName(rt) && !(rt.images || []).length) return;
      var roomLabel = self.getRoomtypeName(rt);
      if (!String(roomLabel).trim() || !rt) return;
      var thumbs = (rt.images || []).filter(function (img) {
        return img.category === 'roomtype_thumbnail';
      });
      var thumbUrl = self.getFirstSelectedImage(thumbs) || (thumbs[0] && thumbs[0].url) || '';

      var matched = rooms.filter(function (r) {
        return r.id === rt.id;
      })[0];
      var structureText = buildRoomStructure(matched);

      var div = document.createElement('div');
      div.className = 'swiper-slide';

      var link = document.createElement('a');
      link.href = self.getRoomMenuLink(rt);
      link.className = 'link';

      var imgBox = document.createElement('div');
      imgBox.className = 'img';
      var img = document.createElement('img');
      if (thumbUrl) {
        img.src = thumbUrl;
        img.alt = roomLabel || '객실 썸네일';
      } else {
        ImageHelpers.applyPlaceholder(img);
      }
      imgBox.appendChild(img);

      var strong = document.createElement('strong');
      strong.textContent = roomLabel;

      var p = document.createElement('p');
      p.textContent = structureText;

      div.appendChild(link);
      div.appendChild(imgBox);
      div.appendChild(strong);
      div.appendChild(p);
      wrapper.appendChild(div);
    });
  };

  IndexMapper.prototype.mapSpecialPreview = function () {
    var facilities = this.getProperty().facilities || [];
    var wrapper = document.querySelector('[data-index-facility-slides]');
    if (!wrapper) return;

    wrapper.innerHTML = '';
    if (!facilities.length) return;

    var self = this;
    facilities.forEach(function (f) {
      var imgUrl =
        self.getFirstSelectedImage(f.images || []) ||
        (f.images && f.images[0] && f.images[0].url) ||
        '';

      var div = document.createElement('div');
      div.className = 'swiper-slide';

      var link = document.createElement('a');
      link.href = 'facility.html?id=' + f.id;
      link.className = 'link';

      var imgBox = document.createElement('div');
      imgBox.className = 'img';
      if (imgUrl) {
        imgBox.style.backgroundImage = 'url(' + imgUrl + ')';
        imgBox.style.backgroundRepeat = 'no-repeat';
        imgBox.style.backgroundPosition = 'center';
        imgBox.style.backgroundSize = 'cover';
      } else {
        ImageHelpers.applyBackgroundPlaceholder(imgBox);
      }

      var txtBox = document.createElement('div');
      txtBox.className = 'txt_box';
      var span = document.createElement('span');
      span.textContent = 'SPECIAL';
      var strong = document.createElement('strong');
      strong.textContent = f.name || '';
      var more = document.createElement('a');
      more.href = '#';
      more.textContent = 'VIEW MORE ▶';
      txtBox.appendChild(span);
      txtBox.appendChild(strong);
      txtBox.appendChild(more);

      div.appendChild(link);
      div.appendChild(imgBox);
      div.appendChild(txtBox);
      wrapper.appendChild(div);
    });
  };

  // MAPPER: property.facilities[].name → [data-index-facility-tags] (시설명에 # 붙여 나열)
  IndexMapper.prototype.mapFacilityTags = function () {
    var facilities = this.getProperty().facilities || [];
    var el = document.querySelector('[data-index-facility-tags]');
    if (!el) return;
    var tags = facilities
      .filter(function (f) {
        return f.name && f.name.trim();
      })
      .map(function (f) {
        return '#' + f.name.trim();
      });
    el.textContent = tags.join(' ');
  };

  // MAPPER: property.propertyThemes → [data-property-themes] (각 테마에 # 붙여 나열, room/room-list와 동일)
  IndexMapper.prototype.mapThemes = function () {
    var el = document.querySelector('[data-property-themes]');
    if (!el) return;
    var themes = this.getProperty().propertyThemes || [];
    el.textContent = themes
      .filter(function (t) {
        return t && t.trim();
      })
      .map(function (t) {
        return '#' + t.trim();
      })
      .join(' ');
  };

  // MAPPER: [data-index-menu-image] ← index.essence.images[isSelected] (백오피스 핵심 메시지 섹션)
  // 원본 .menu_li 3칸(이용안내 · 펜션소개 · 오시는길)은 각 페이지 히어로와 다른, 손으로 고른 컷이다.
  //   1) 크롤러가 담은 사진은 description 마커(menu_reservation 등)가 붙은 칸에 넣는다
  //   2) 마커 없는 사진(백오피스에서 올린 것)은 남은 칸에 앞에서부터 순서대로 넣는다
  //   3) 그래도 빈 칸은 그 페이지 히어로 첫 장으로 채운다
  IndexMapper.prototype.mapMenuImages = function () {
    var pages = this.getPages();
    var section = pages.index && pages.index.sections && pages.index.sections[0];
    var essence = this.getSelectedImages(
      (section && section.essence && section.essence.images) || []
    ).filter(function (im) {
      return !!im.url;
    });
    var cells = Array.prototype.slice.call(document.querySelectorAll('[data-index-menu-image]'));
    var keys = cells.map(function (img) {
      return img.getAttribute('data-index-menu-image');
    });

    var urls = {};
    var unmarked = [];
    essence.forEach(function (im) {
      var key = keys.filter(function (k) {
        return im.description === 'menu_' + k;
      })[0];
      if (key && !urls[key]) urls[key] = im.url;
      else unmarked.push(im);
    });

    var self = this;
    cells.forEach(function (img, i) {
      var key = keys[i];
      var url = urls[key];
      if (!url && unmarked.length) url = unmarked.shift().url;
      if (!url) {
        var page = pages[key];
        var hero = page && page.sections && page.sections[0] && page.sections[0].hero;
        url = self.getFirstSelectedImage((hero && hero.images) || []);
      }
      if (url) {
        img.src = url;
      } else {
        ImageHelpers.applyPlaceholder(img);
      }
    });
  };

  document.addEventListener('DOMContentLoaded', function () {
    if (window.previewHandler) return;
    var mapper = new IndexMapper();
    mapper.initialize();
    global.indexMapperInstance = mapper;
  });

  // 조기 랜딩 가드 — 매핑을 기다리지 않고 이 스크립트가 로드되자마자 랜딩 여부부터 판단한다.
  //   standalone 에서는 preview-handler 가 어드민 데이터를 2초 기다린 뒤에야 index 를 매핑하는데,
  //   그 사이 헤더 매핑이 렌더 게이트를 먼저 풀어 매핑 전 index(히어로 < > 화살표 등)가 보였다가
  //   랜딩으로 넘어갔다. 판단이 끝날 때까지 __tplReveal 을 붙잡아 둔다.
  //   - 랜딩 진입 대상(shouldEnterLanding) → 화면을 풀지 않고 곧장 landing.html. 이동 판단 뒤에 헤더 매핑이
  //     끝나며 노출을 요청해도 무시한다 (판단 = 노출 허용으로 보면 페이지를 떠나기 직전 index 가 비친다)
  //   - 그 외 → 붙잡아 둔 노출을 그대로 진행 (기존과 같은 화면. JSON 한 번 더 읽는 시간만큼 늦게 뜰 수 있다)
  //   - 네트워크 실패/지연 대비 3초 뒤에는 무조건 판단을 끝낸다 (head 의 렌더 게이트 타임아웃과 같은 값)
  //   iframe(어드민 프리뷰)·내부 이동은 JSON 을 읽기 전에 바로 건너뛴다 (어차피 랜딩으로 안 보낸다).
  (function earlyLandingGate() {
    if (window.top !== window.self) return;
    if (isFromSameSite() || isFromAdminPreview()) return;

    var reveal = window.__tplReveal;
    var decided = false;
    var pending = false;

    function finish() {
      if (decided) return;
      decided = true;
      if (pending && reveal) reveal();
    }

    window.__tplReveal = function () {
      if (leavingToLanding) return; // 랜딩으로 떠나는 중 — 노출하지 않는다
      if (decided) {
        if (reveal) reveal();
      } else {
        pending = true;
      }
    };

    setTimeout(function () {
      pending = true;
      finish();
    }, 3000);

    fetch('standard-template-data.json?t=' + Date.now())
      .then(function (res) {
        return res.json();
      })
      .then(function (data) {
        var customFields = (data && data.homepage && data.homepage.customFields) || (data && data.customFields) || {};
        var landing = customFields.pages && customFields.pages.landing;
        if (!decided && shouldEnterLanding(landing)) {
          decided = true;
          goToLanding(); // 노출하지 않고 이동한다 (이후 들어오는 노출 요청은 무시)
          return;
        }
        finish();
      })
      .catch(finish);
  })();

  global.IndexMapper = IndexMapper;
})(window);
