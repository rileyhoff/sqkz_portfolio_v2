(() => {
  // --- DOM references & state ---
  const artworksContainer = document.getElementById('artworks');
  const availableOnlyButton = document.getElementById('available-only');
  const resetArtworkFiltersButton = document.getElementById('reset-artwork-filters');
  const artworksEmptyState = document.querySelector('.artworks-empty-state');
  const mainImageViewButton = document.getElementById('main-image-view');
  const detailImageViewButton = document.getElementById('detail-image-view');
  const gridSizeSlider = document.getElementById('grid-size-slider');
  const gridSizeDecreaseButton = document.getElementById('grid-size-decrease');
  const gridSizeIncreaseButton = document.getElementById('grid-size-increase');

  const fullscreen = document.getElementById('fullscreen');
  const fullscreenBackColumn = fullscreen.querySelector('.fullscreen-back-column');
  const fullscreenBackButton = document.getElementById('fullscreen-back');

  const aboutContainer = document.getElementById('about');
  const aboutLink = document.getElementById('about-link');
  const aboutBackButton = document.getElementById('about-back');

  const contactContainer = document.getElementById('contact');
  const contactLink = document.getElementById('contact-link');
  const contactBackButton = document.getElementById('contact-back');
  const inquiryPanel = document.getElementById('inquiry-panel');
  const artTitleElement = document.getElementById('art_title');
  const artDetailsElement = document.getElementById('art_details');
  const sampleImage = document.getElementById('sample_img');
  const artIdInput = document.getElementById('art_id');
  const contactHeading = document.getElementById('contact_heading');
  const contactNameInput = document.getElementById('txt_name');
  const contactMessageInput = document.getElementById('txt_message');

  const navigation = document.querySelector('nav');
  const categoryLinks = [...document.querySelectorAll('.category > li > a[data-category]')];
  const subcategoryLinks = [...document.querySelectorAll('.subpages a[data-subcategory]')];
  const breadcrumbs = document.querySelector('.breadcrumbs');
  const galleryReturnLink = document.querySelector('.gallery-return-link');
  const pageHeader = document.querySelector('header');
  const pageLogo = pageHeader.querySelector('.logo');
  const statusMessage = document.getElementById('sent_msg');

  pageLogo.addEventListener('click', () => {
    if (mobileViewport.matches && !fullscreen.hidden) {
      requestOverlayClose(fullscreen, closeFullscreen);
      return;
    }
    document.body.scrollTo({ top: 0, behavior: 'smooth' });
  });

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mobileViewport = window.matchMedia('(max-width: 767px)');
  let mobileOverlayCloseAllowed = false;

  const bioContainer = aboutContainer.querySelector('.bio');
  const bioParagraph = bioContainer?.querySelector('p');
  const bioImage = bioContainer?.querySelector('.profile-pic');
  let restoreBioImageHover = () => {};

  if (bioContainer && bioParagraph && bioImage) {
    let bioPointerActive = false;
    let bioImagePositioned = false;
    let bioOverlapBounds = [];
    let bioImageWidth = 0;
    let bioImageHeight = 0;
    let bioImageX = 0;
    let bioImageY = 0;
    let bioTargetX = 0;
    let bioTargetY = 0;
    let bioAnimationFrame = 0;
    let bioReboundFrame = 0;
    let lastBioFrameTime = 0;
    const bioImageVerticalOffset = 8;
    const bioOverlapTargets = [
      bioParagraph,
      ...bioContainer.querySelectorAll('a.btn')
    ];
    const mobileBioOverlapTargets = [
      bioContainer.querySelector('h2'),
      bioParagraph,
      ...bioContainer.querySelectorAll('a.btn')
    ].filter((element) => element !== null);
    let mobileBioOverlapFrame = 0;
    let bioViewportIsMobile = mobileViewport.matches;
    const bioImageSources = [
      './imgs/profile_1.webp',
      './imgs/profile_2.webp',
      './imgs/profile_3.webp',
      './imgs/profile_4.webp'
    ];
    let bioImageIndex = bioImageSources.indexOf(bioImage.getAttribute('src'));
    if (bioImageIndex < 0) bioImageIndex = 0;
    bioImage.addEventListener('error', () => {
      const fallbackSource = bioImageSources[bioImageIndex].replace(/\.webp$/i, '.jpg');
      if (bioImage.getAttribute('src') !== fallbackSource) bioImage.src = fallbackSource;
    });
    let bioPointerX = 0;
    let bioPointerY = 0;
    const originalBioImageStyle = bioImage.getAttribute('style');
    const originalBioContainerStyle = bioContainer.getAttribute('style');

    const updateMobileBioOverlap = () => {
      mobileBioOverlapFrame = 0;
      if (!mobileViewport.matches || aboutContainer.hidden) return;

      const imageBounds = bioImage.getBoundingClientRect();
      const overlapsContent = mobileBioOverlapTargets.some((element) => {
        const bounds = element.getBoundingClientRect();
        return imageBounds.left < bounds.right
          && imageBounds.right > bounds.left
          && imageBounds.top < bounds.bottom
          && imageBounds.bottom > bounds.top;
      });
      bioImage.classList.toggle('overlap', overlapsContent);
    };

    const scheduleMobileBioOverlapUpdate = () => {
      if (!mobileViewport.matches || mobileBioOverlapFrame) return;
      mobileBioOverlapFrame = requestAnimationFrame(updateMobileBioOverlap);
    };

    aboutContainer.addEventListener('scroll', scheduleMobileBioOverlapUpdate, { passive: true });
    aboutContainer.addEventListener('animationend', (event) => {
      if (event.target === aboutContainer && event.animationName === 'fullscreen-rise') {
        scheduleMobileBioOverlapUpdate();
      }
    });

    const advanceBioImage = () => {
      bioImageIndex = (bioImageIndex + 1) % bioImageSources.length;
      bioImage.src = bioImageSources[bioImageIndex];
    };

    bioImage.addEventListener('click', advanceBioImage);
    bioImage.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      advanceBioImage();
    });

    bioImage.addEventListener('load', () => {
      if (!bioImagePositioned) {
        scheduleMobileBioOverlapUpdate();
        return;
      }
      const bounds = bioImage.getBoundingClientRect();
      bioImageWidth = bounds.width;
      bioImageHeight = bounds.height;
      const bioBounds = bioContainer.getBoundingClientRect();
      const currentPosition = clampBioImagePosition(bioImageX, bioImageY, bioBounds);
      bioImageX = currentPosition.x;
      bioImageY = currentPosition.y;
      if (bioPointerActive) {
        const targetPosition = clampBioImagePosition(
          bioPointerX - bioBounds.left - bioImageWidth / 2,
          bioPointerY - bioBounds.top - bioImageHeight / 2 + bioImageVerticalOffset,
          bioBounds
        );
        bioTargetX = targetPosition.x;
        bioTargetY = targetPosition.y;
        if (reducedMotion.matches) {
          bioImageX = bioTargetX;
          bioImageY = bioTargetY;
        } else if (!bioAnimationFrame) {
          bioAnimationFrame = requestAnimationFrame(animateBioImage);
        }
      }
      renderBioImagePosition();
    });

    const clearBioImageRebound = () => {
      if (bioReboundFrame) {
        cancelAnimationFrame(bioReboundFrame);
        bioReboundFrame = 0;
      }
      bioImage.classList.remove('rebound');
      bioImage.style.removeProperty('--bio-rebound-x');
      bioImage.style.removeProperty('--bio-rebound-y');
      bioImage.style.removeProperty('--bio-rebound-return-x');
      bioImage.style.removeProperty('--bio-rebound-return-y');
    };

    bioImage.addEventListener('animationend', (event) => {
      if (event.animationName === 'bio-image-rebound') {
        bioImage.classList.remove('rebound');
        bioImage.style.removeProperty('--bio-rebound-x');
        bioImage.style.removeProperty('--bio-rebound-y');
        bioImage.style.removeProperty('--bio-rebound-return-x');
        bioImage.style.removeProperty('--bio-rebound-return-y');
      }
    });

    const stopBioImageTracking = (rebound = false, event = null) => {
      const wasActive = bioPointerActive;
      bioPointerActive = false;
      if (bioAnimationFrame) {
        cancelAnimationFrame(bioAnimationFrame);
        bioAnimationFrame = 0;
      }
      if (mobileBioOverlapFrame) {
        cancelAnimationFrame(mobileBioOverlapFrame);
        mobileBioOverlapFrame = 0;
      }
      lastBioFrameTime = 0;
      if (rebound && wasActive && bioImagePositioned && !reducedMotion.matches) {
        clearBioImageRebound();
        const bioBounds = bioContainer.getBoundingClientRect();
        const overshoot = 6;
        const reboundX = event?.clientX < bioBounds.left
          ? -overshoot
          : event?.clientX > bioBounds.right
            ? overshoot
            : 0;
        const reboundY = event?.clientY < bioBounds.top
          ? -overshoot
          : event?.clientY > bioBounds.bottom
            ? overshoot
            : 0;
        bioImage.style.setProperty('--bio-rebound-x', `${reboundX}px`);
        bioImage.style.setProperty('--bio-rebound-y', `${reboundY}px`);
        bioImage.style.setProperty('--bio-rebound-return-x', `${-reboundX * 0.02}px`);
        bioImage.style.setProperty('--bio-rebound-return-y', `${-reboundY * 0.02}px`);
        bioReboundFrame = requestAnimationFrame(() => {
          bioReboundFrame = 0;
          if (!bioPointerActive) bioImage.classList.add('rebound');
        });
      }
    };

    const restoreBioImage = () => {
      stopBioImageTracking();
      clearBioImageRebound();
      bioImage.classList.remove('overlap');
      bioImage.removeAttribute('style');
      if (originalBioImageStyle !== null) bioImage.setAttribute('style', originalBioImageStyle);
      bioContainer.removeAttribute('style');
      if (originalBioContainerStyle !== null) {
        bioContainer.setAttribute('style', originalBioContainerStyle);
      }
      bioImagePositioned = false;
    };
    restoreBioImageHover = restoreBioImage;

    const updateBioOverlapBounds = (bioBounds) => {
      bioOverlapBounds = bioOverlapTargets.map((element) => {
        const bounds = element.getBoundingClientRect();
        return {
          left: bounds.left - bioBounds.left,
          top: bounds.top - bioBounds.top,
          right: bounds.right - bioBounds.left,
          bottom: bounds.bottom - bioBounds.top
        };
      });
    };

    const renderBioImagePosition = () => {
      bioImage.style.transform = `translate3d(${bioImageX}px, ${bioImageY}px, 0)`;
      const overlapsContent = bioOverlapBounds.some((bounds) => (
        bioImageX < bounds.right
        && bioImageX + bioImageWidth > bounds.left
        && bioImageY < bounds.bottom
        && bioImageY + bioImageHeight > bounds.top
      ));
      bioImage.classList.toggle('overlap', overlapsContent);
    };

    const clampBioImagePosition = (x, y, bioBounds) => ({
      x: Math.max(0, Math.min(x, bioBounds.width - bioImageWidth)),
      y: Math.max(0, Math.min(y, bioBounds.height - bioImageHeight))
    });

    const animateBioImage = (timestamp) => {
      bioAnimationFrame = 0;
      if (!bioPointerActive) return;

      const elapsed = lastBioFrameTime
        ? Math.min(timestamp - lastBioFrameTime, 64)
        : 16.67;
      lastBioFrameTime = timestamp;
      const easing = 1 - Math.exp(-elapsed / 80);
      bioImageX += (bioTargetX - bioImageX) * easing;
      bioImageY += (bioTargetY - bioImageY) * easing;

      if (Math.abs(bioTargetX - bioImageX) < 0.25
        && Math.abs(bioTargetY - bioImageY) < 0.25) {
        bioImageX = bioTargetX;
        bioImageY = bioTargetY;
      }
      renderBioImagePosition();

      if (bioImageX !== bioTargetX || bioImageY !== bioTargetY) {
        bioAnimationFrame = requestAnimationFrame(animateBioImage);
      } else {
        lastBioFrameTime = 0;
      }
    };

    const moveBioImageToPointer = (event, bioBounds) => {
      bioPointerX = event.clientX;
      bioPointerY = event.clientY;
      const position = clampBioImagePosition(
        event.clientX - bioBounds.left - bioImageWidth / 2,
        event.clientY - bioBounds.top - bioImageHeight / 2 + bioImageVerticalOffset,
        bioBounds
      );
      bioTargetX = position.x;
      bioTargetY = position.y;

      if (reducedMotion.matches) {
        bioImageX = bioTargetX;
        bioImageY = bioTargetY;
        renderBioImagePosition();
      } else if (!bioAnimationFrame) {
        bioAnimationFrame = requestAnimationFrame(animateBioImage);
      }
    };

    const startBioImageTracking = (event) => {
      if (event.pointerType === 'touch' || mobileViewport.matches) return;
      clearBioImageRebound();
      bioPointerActive = true;
      if (!bioImagePositioned) {
        const bioBounds = bioContainer.getBoundingClientRect();
        const imageBounds = bioImage.getBoundingClientRect();
        bioImageWidth = imageBounds.width;
        bioImageHeight = imageBounds.height;
        const position = clampBioImagePosition(
          imageBounds.left - bioBounds.left,
          imageBounds.top - bioBounds.top,
          bioBounds
        );
        bioImageX = position.x;
        bioImageY = position.y;
        bioTargetX = bioImageX;
        bioTargetY = bioImageY;
        bioContainer.style.position = 'relative';
        bioContainer.style.isolation = 'isolate';
        bioImage.style.position = 'absolute';
        bioImage.style.float = 'none';
        bioImage.style.zIndex = '-1';
        bioImage.style.pointerEvents = 'auto';
        bioImage.style.width = `${bioImageWidth}px`;
        bioImage.style.height = 'auto';
        bioImage.style.margin = '0';
        bioImage.style.left = '0';
        bioImage.style.top = '0';
        bioImage.style.willChange = 'transform';
        renderBioImagePosition();
        bioImagePositioned = true;
      }
      const bounds = bioContainer.getBoundingClientRect();
      updateBioOverlapBounds(bounds);
      moveBioImageToPointer(event, bounds);
    };

    window.addEventListener('pointermove', (event) => {
      if (mobileViewport.matches) {
        if (bioPointerActive || bioImagePositioned) restoreBioImage();
        return;
      }
      if (event.pointerType === 'touch') {
        stopBioImageTracking();
        return;
      }
      const bounds = bioContainer.getBoundingClientRect();
      const pointerInside = !aboutContainer.hidden
        && bioContainer.getClientRects().length > 0
        && event.clientX >= bounds.left
        && event.clientX <= bounds.right
        && event.clientY >= bounds.top
        && event.clientY <= bounds.bottom;
      if (!pointerInside) {
        if (bioPointerActive) stopBioImageTracking(true, event);
        return;
      }
      if (!bioPointerActive) {
        startBioImageTracking(event);
        return;
      }
      moveBioImageToPointer(event, bounds);
    }, true);

    bioContainer.addEventListener('pointerleave', (event) => {
      if (event.relatedTarget && bioContainer.contains(event.relatedTarget)) return;
      stopBioImageTracking(true, event);
    });

    window.addEventListener('resize', () => {
      if (mobileViewport.matches) {
        bioViewportIsMobile = true;
        restoreBioImage();
        scheduleMobileBioOverlapUpdate();
        return;
      }
      if (bioViewportIsMobile) bioImage.classList.remove('overlap');
      bioViewportIsMobile = false;
      if (!bioImagePositioned) return;

      const bioBounds = bioContainer.getBoundingClientRect();
      updateBioOverlapBounds(bioBounds);
      const currentPosition = clampBioImagePosition(bioImageX, bioImageY, bioBounds);
      bioImageX = currentPosition.x;
      bioImageY = currentPosition.y;
      if (bioPointerActive) {
        const targetPosition = clampBioImagePosition(
          bioPointerX - bioBounds.left - bioImageWidth / 2,
          bioPointerY - bioBounds.top - bioImageHeight / 2 + bioImageVerticalOffset,
          bioBounds
        );
        bioTargetX = targetPosition.x;
        bioTargetY = targetPosition.y;
      } else {
        bioTargetX = bioImageX;
        bioTargetY = bioImageY;
      }

      if (reducedMotion.matches || !bioPointerActive) {
        bioImageX = bioTargetX;
        bioImageY = bioTargetY;
        renderBioImagePosition();
      } else if (!bioAnimationFrame) {
        bioAnimationFrame = requestAnimationFrame(animateBioImage);
      }
    });
  }

  let showAvailableOnly = false;
  let showDetailImages = false;
  let currentCategory;
  let currentSubcategory = 'all';
  let isInitializing = true;
  let fullscreenReturnScrollY = 0;
  let lastOpenedArtwork;
  let lastContactTrigger;

  // --- Header visibility & sizing ---
  let previousScrollTop = document.body.scrollTop;
  let headerUpdatePending = false;
  let mouseY = Infinity;
  let mobileDockInteractionUntil = 0;
  let mobileUpwardScrollDistance = 0;
  let topEdgeRevealActive = false;
  let topEdgeHideTimeout;

  const setHeaderHidden = (hidden) => {
    pageHeader.classList.toggle('is-hidden', hidden);
    document.body.classList.toggle('header-hidden', hidden);
  };

  const getHeaderHideThreshold = () => (mobileViewport.matches ? 0 : pageHeader.offsetHeight);

  const isHeaderRevealActive = () => pageHeader.matches(':hover')
    || mouseY <= 20
    || (mobileViewport.matches && performance.now() < mobileDockInteractionUntil);

  const holdMobileDockVisible = () => {
    if (!mobileViewport.matches) return;
    mobileDockInteractionUntil = performance.now() + 1500;
    setHeaderHidden(false);
  };

  document.querySelectorAll('nav, header .controls').forEach((dockControl) => {
    ['pointerdown', 'pointermove', 'pointerup', 'click', 'input', 'change', 'keydown', 'focusin']
      .forEach((eventType) => {
        dockControl.addEventListener(eventType, holdMobileDockVisible, { passive: true });
      });
  });

  const updateHeaderVisibility = () => {
    const scrollTop = document.body.scrollTop;
    const scrollDirection = scrollTop - previousScrollTop;
    pageHeader.classList.toggle('is-scrolled', scrollTop > 0);

    if (document.body.classList.contains('fullscreen-active')
      || scrollTop <= getHeaderHideThreshold()
      || isHeaderRevealActive()) {
      mobileUpwardScrollDistance = 0;
      setHeaderHidden(false);
    } else if (scrollDirection > 0) {
      mobileUpwardScrollDistance = 0;
      setHeaderHidden(true);
    } else if (scrollDirection < 0) {
      if (!mobileViewport.matches) {
        setHeaderHidden(false);
      } else if (pageHeader.classList.contains('is-hidden')) {
        mobileUpwardScrollDistance += -scrollDirection;
        if (mobileUpwardScrollDistance >= 24) {
          mobileUpwardScrollDistance = 0;
          setHeaderHidden(false);
        }
      }
    }

    previousScrollTop = scrollTop;
    headerUpdatePending = false;
  };

  pageHeader.addEventListener('mouseenter', () => setHeaderHidden(false));
  document.addEventListener('mousemove', (event) => {
    mouseY = event.clientY;
    if (mouseY <= 20) {
      topEdgeRevealActive = true;
      window.clearTimeout(topEdgeHideTimeout);
      setHeaderHidden(false);
    } else if (topEdgeRevealActive) {
      window.clearTimeout(topEdgeHideTimeout);
      topEdgeHideTimeout = window.setTimeout(() => {
        if (mouseY <= 20
          || pageHeader.matches(':hover')
          || document.body.classList.contains('fullscreen-active')) return;
        topEdgeRevealActive = false;
        if (document.body.scrollTop > getHeaderHideThreshold()) setHeaderHidden(true);
      }, 240);
    }
  }, { passive: true });

  document.body.addEventListener('scroll', () => {
    if (headerUpdatePending) return;
    headerUpdatePending = true;
    requestAnimationFrame(updateHeaderVisibility);
  }, { passive: true });

  const syncHeaderHeight = () => {
    document.body.style.setProperty('--sticky-header-height', `${pageHeader.offsetHeight}px`);
  };
  new ResizeObserver(syncHeaderHeight).observe(pageHeader);
  syncHeaderHeight();
  pageHeader.classList.toggle('is-scrolled', previousScrollTop > 0);

  // --- Artwork image helpers & grid rendering ---
  const STATUS_LABELS = {
    available: 'Available',
    sold: 'Sold',
    hold: 'On hold',
    nfs: 'Not for sale'
  };

  const getArtworkStatus = (price) => {
    if (price === 1111 || price === 'sold') return 'sold';
    if (price === 1 || price === 'hold') return 'hold';
    if (price === 0 || price === 'NFS') return 'nfs';
    return 'available';
  };

  const setImageSource = (image, source) => {
    if (image.getAttribute('src') !== source) image.classList.remove('is-loaded');
    image.src = source;
  };

  const getWebpImageSource = (source) => source.replace(/\.(?:jpe?g)$/i, '.webp');

  const getDetailImageSources = (artwork, imageNumber) => {
    const artworkPath = `./imgs/${artwork.section}`;
    const dotIndex = artwork.file.lastIndexOf('.');
    const fileStem = dotIndex >= 0 ? artwork.file.slice(0, dotIndex) : artwork.file;
    const detailDir = `${artworkPath}/details`;
    const defaultExtensions = artwork.file.toLowerCase().endsWith('.avif')
      ? ['avif', 'webp', 'jpg', 'JPG']
      : ['webp', 'avif', 'jpg', 'JPG'];
    const detailExtensions = [...new Set([
      artwork.detail_extension,
      ...defaultExtensions
    ].filter(Boolean))];
    const detailFolders = artwork.detail_folder
      ? [artwork.detail_folder]
      : [fileStem, artwork.file];

    return detailFolders.flatMap((folder) => (
      detailExtensions.map((extension) => `${detailDir}/${folder}/${imageNumber}.${extension}`)
    ));
  };

  const createArtworkFigure = (artwork, index) => {
    const artworkStatus = getArtworkStatus(artwork.price);
    const artworkPath = `./imgs/${artwork.section}`;
    const originalImageSrc = `${artworkPath}/${artwork.file}`;
    const imageSrc = getWebpImageSource(originalImageSrc);
    const detailSources = artwork.detail_imgs ? getDetailImageSources(artwork, 1) : [];

    const figure = document.createElement('figure');
    figure.className = 'artwork';
    figure.tabIndex = 0;
    figure.setAttribute('role', 'button');
    figure.setAttribute('aria-label', `View artwork: ${artwork.title}`);
    figure.dataset.artworkId = artwork.id;
    figure.dataset.section = artwork.section;
    figure.dataset.subsection = artwork.subsection;
    figure.dataset.available = String(artworkStatus === 'available');
    figure.dataset.status = artworkStatus;

    const image = document.createElement('img');
    image.alt = artwork.title;
    image.srcset = `${getWebpImageSource(`${artworkPath}/500px/${artwork.file}`)} 500w, `
      + `${getWebpImageSource(`${artworkPath}/1000px/${artwork.file}`)} 1000w, `
      + `${imageSrc} 1700w`;
    image.sizes = '(min-width: 1200px) 25vw, (min-width: 768px) 33vw, 50vw';
    image.dataset.mainSrc = imageSrc;
    image.dataset.mainSrcset = image.srcset;
    image.dataset.detailSources = JSON.stringify(detailSources);
    image.dataset.detailIndex = '-1';
    image.loading = index < 4 ? 'eager' : 'lazy';
    image.fetchPriority = index < 4 ? 'high' : 'auto';
    image.decoding = 'async';

    image.addEventListener('load', () => {
      requestAnimationFrame(() => {
        image.classList.add('is-loaded');
        figure.classList.add('is-loaded');
      });
    });

    image.addEventListener('animationend', (event) => {
      if (event.animationName === 'artwork-enter') {
        figure.classList.remove('is-filter-entering');
      }
    });

    image.addEventListener('error', () => {
      const detailIndex = Number(image.dataset.detailIndex);
      if (detailIndex >= 0) {
        const nextIndex = detailIndex + 1;
        if (nextIndex < detailSources.length) {
          image.dataset.detailIndex = String(nextIndex);
          setImageSource(image, detailSources[nextIndex]);
          return;
        }
        image.dataset.detailIndex = '-1';
        image.dataset.detailUnavailable = 'true';
        image.srcset = image.dataset.mainSrcset;
        setImageSource(image, image.dataset.mainSrc);
        return;
      }

      image.removeAttribute('srcset');
      image.dataset.mainSrcset = '';
      setImageSource(image, originalImageSrc);
    });

    setImageSource(image, imageSrc);
    figure.append(image);
    figure.addEventListener('click', () => openArtwork(figure));
    figure.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openArtwork(figure);
      }
    });

    return figure;
  };

  artworks.forEach((artwork, index) => {
    if (!artwork.file || !artwork.section) return;
    artworksContainer.append(createArtworkFigure(artwork, index));
  });

  const createViewerImage = (sources, alt, className, loading, imageOptions = {}) => {
    const image = document.createElement('img');
    let sourceIndex = 0;

    image.alt = alt;
    image.className = className;
    image.loading = loading;
    image.decoding = 'async';
    if (imageOptions.fetchPriority) image.fetchPriority = imageOptions.fetchPriority;
    if (imageOptions.sizes) image.sizes = imageOptions.sizes;
    if (imageOptions.srcset) image.srcset = imageOptions.srcset;

    image.addEventListener('error', () => {
      sourceIndex += 1;
      if (sourceIndex < sources.length) {
        image.removeAttribute('srcset');
        image.src = sources[sourceIndex];
      } else {
        image.closest('figure, button')?.setAttribute('hidden', '');
      }
    });

    image.src = sources[0];
    return image;
  };

  // --- URL & overlay helpers ---
  const updateUrl = (hash, { subcategory, art, overlay = null, push = false } = {}) => {
    const url = new URL(window.location.href);
    url.hash = hash;

    if (art !== undefined && art !== null) {
      url.searchParams.set('art', String(art));
    } else {
      url.searchParams.delete('art');
    }

    if (subcategory !== undefined) {
      if (subcategory === 'all') {
        url.searchParams.delete('subcategory');
      } else {
        url.searchParams.set('subcategory', subcategory);
      }
    }

    const state = window.history.state && typeof window.history.state === 'object'
      ? { ...window.history.state }
      : {};
    if (overlay) state.galleryOverlay = overlay;
    else delete state.galleryOverlay;

    if (push && !window.history.state?.galleryOverlay) {
      window.history.pushState(state, '', url.href);
    } else {
      window.history.replaceState(state, '', url.href);
    }
  };

  const overlayCloseHandlers = new WeakMap();

  const clearOverlayClosing = (overlay) => {
    const pendingHandler = overlayCloseHandlers.get(overlay);
    if (pendingHandler) {
      overlay.removeEventListener('animationend', pendingHandler);
      overlayCloseHandlers.delete(overlay);
    }
    overlay.classList.remove('fullscreen-closing');
  };

  const syncOverlayBodyState = () => {
    const hasOverlayOpen = !fullscreen.hidden || !aboutContainer.hidden || !contactContainer.hidden;
    document.body.classList.toggle('fullscreen-active', hasOverlayOpen);
    document.body.classList.toggle(
      'about-contact-active',
      !aboutContainer.hidden || !contactContainer.hidden
    );
  };

  const setCategoryNavActive = (isActive) => {
    if (!currentCategory) return;
    document.querySelector(`.category .${currentCategory}`)?.classList.toggle('active', isActive);
  };

  const setNavLinkActive = (link, isActive) => {
    link.classList.toggle('active', isActive);
    if (isActive) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  };

  const closeOverlay = (overlay, onFinish) => {
    if (overlay.hidden || overlay.classList.contains('fullscreen-closing')) return;
    if (reducedMotion.matches) {
      onFinish();
      return;
    }

    overlay.classList.add('fullscreen-closing');
    const handleAnimationEnd = (event) => {
      if (event.target !== overlay || event.animationName !== 'fullscreen-fall') return;
      overlay.removeEventListener('animationend', handleAnimationEnd);
      overlayCloseHandlers.delete(overlay);
      onFinish();
    };
    overlayCloseHandlers.set(overlay, handleAnimationEnd);
    overlay.addEventListener('animationend', handleAnimationEnd);
  };

  const resetFullscreenState = () => {
    clearOverlayClosing(fullscreen);
    fullscreen.classList.remove('mobile-overlay-dragging');
    fullscreen.style.translate = '';
    fullscreen.hidden = true;
    fullscreen.replaceChildren(fullscreenBackColumn);
  };

  const resetAboutState = () => {
    restoreBioImageHover();
    clearOverlayClosing(aboutContainer);
    aboutContainer.classList.remove('mobile-overlay-dragging');
    aboutContainer.style.translate = '';
    aboutContainer.scrollTop = 0;
    aboutContainer.hidden = true;
    setNavLinkActive(aboutLink, false);
  };

  const setInquiryArtwork = (artwork) => {
    if (!artwork) {
      if (contactContainer.classList.contains('has-inquiry')) {
        contactMessageInput.value = '';
      }
      contactContainer.classList.remove('has-inquiry');
      contactHeading.textContent = 'Contact me';
      inquiryPanel.hidden = true;
      artIdInput.value = '';
      artTitleElement.textContent = '';
      artDetailsElement.textContent = '';
      sampleImage.onerror = null;
      sampleImage.removeAttribute('src');
      sampleImage.alt = '';
      return;
    }

    const fallbackSrc = `./imgs/${artwork.section}/${artwork.file}`;
    const artworkName = artwork.title || 'this piece';
    contactContainer.classList.add('has-inquiry');
    contactHeading.textContent = 'Art inquiry';
    contactMessageInput.value = `Hello, I'm interested in purchasing the artwork '${artworkName}'. Is it still available?`;
    artIdInput.value = String(artwork.id);
    artTitleElement.textContent = artwork.title || '';
    artDetailsElement.textContent = [artwork.dimensions, artwork.medium].filter(Boolean).join(' · ');
    sampleImage.alt = artwork.title || '';
    sampleImage.onerror = () => {
      sampleImage.onerror = null;
      if (sampleImage.getAttribute('src') !== fallbackSrc) sampleImage.src = fallbackSrc;
    };
    sampleImage.src = getWebpImageSource(`./imgs/${artwork.section}/500px/${artwork.file}`);
    inquiryPanel.hidden = false;
  };

  const resetContactState = () => {
    clearOverlayClosing(contactContainer);
    contactContainer.classList.remove('mobile-overlay-dragging');
    contactContainer.style.translate = '';
    contactContainer.hidden = true;
    setNavLinkActive(contactLink, false);
    setInquiryArtwork(null);
  };

  const closeFullscreen = (skipUrlSync = false) => {
    if (mobileViewport.matches && !mobileOverlayCloseAllowed) return;
    closeOverlay(fullscreen, () => {
      resetFullscreenState();
      syncOverlayBodyState();
      if (!skipUrlSync && currentCategory) {
        updateUrl(currentCategory, { subcategory: currentSubcategory });
      }
      window.scrollTo(0, fullscreenReturnScrollY);
      lastOpenedArtwork?.focus({ preventScroll: true });
    });
  };

  const closeAbout = (skipUrlSync = false) => {
    if (mobileViewport.matches && !mobileOverlayCloseAllowed) return;
    if (aboutContainer.hidden || aboutContainer.classList.contains('fullscreen-closing')) return;
    restoreBioImageHover();
    setNavLinkActive(aboutLink, false);
    closeOverlay(aboutContainer, () => {
      resetAboutState();
      syncOverlayBodyState();
      setCategoryNavActive(true);
      if (currentCategory && !skipUrlSync) {
        updateUrl(currentCategory, { subcategory: currentSubcategory });
      }
    });
  };

  const closeContact = (skipUrlSync = false) => {
    if (mobileViewport.matches && !mobileOverlayCloseAllowed) return;
    if (contactContainer.hidden || contactContainer.classList.contains('fullscreen-closing')) return;
    setNavLinkActive(contactLink, false);
    closeOverlay(contactContainer, () => {
      resetContactState();
      syncOverlayBodyState();
      setCategoryNavActive(true);
      if (currentCategory && !skipUrlSync) {
        updateUrl(currentCategory, { subcategory: currentSubcategory });
      }
      if (lastContactTrigger?.isConnected) lastContactTrigger.focus({ preventScroll: true });
      lastContactTrigger = null;
    });
  };

  const requestOverlayClose = (overlay, close) => {
    if (overlay.hidden || overlay.classList.contains('fullscreen-closing')) return;
    if (mobileViewport.matches && window.history.state?.galleryOverlay) {
      window.history.back();
      return;
    }

    const previousCloseAllowed = mobileOverlayCloseAllowed;
    mobileOverlayCloseAllowed = true;
    try {
      close();
    } finally {
      mobileOverlayCloseAllowed = previousCloseAllowed;
    }
  };

  window.addEventListener('popstate', () => {
    if (!mobileViewport.matches) return;
    const close = !fullscreen.hidden
      ? closeFullscreen
      : !aboutContainer.hidden
        ? closeAbout
        : !contactContainer.hidden
          ? closeContact
          : null;
    if (!close) return;

    const previousCloseAllowed = mobileOverlayCloseAllowed;
    mobileOverlayCloseAllowed = true;
    try {
      close(true);
    } finally {
      mobileOverlayCloseAllowed = previousCloseAllowed;
    }
  });

  const enableMobileDragToClose = (overlay, close) => {
    let touchStart = null;
    let isDragging = false;

    const resetDrag = () => {
      touchStart = null;
      if (!isDragging) return;
      isDragging = false;
      overlay.classList.remove('mobile-overlay-dragging');
      overlay.style.translate = '0 0';
    };

    overlay.addEventListener('touchstart', (event) => {
      if (!mobileViewport.matches
        || overlay.hidden
        || overlay.classList.contains('fullscreen-closing')
        || overlay.scrollTop > 1
        || event.touches.length !== 1) {
        touchStart = null;
        return;
      }

      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('a, button, input, textarea, select, [contenteditable="true"]')) {
        touchStart = null;
        return;
      }

      touchStart = {
        x: event.touches[0].clientX,
        y: event.touches[0].clientY
      };
    }, { passive: true });

    overlay.addEventListener('touchmove', (event) => {
      if (!touchStart || !mobileViewport.matches || overlay.hidden || event.touches.length !== 1) {
        resetDrag();
        return;
      }

      const deltaX = event.touches[0].clientX - touchStart.x;
      const deltaY = event.touches[0].clientY - touchStart.y;

      if (!isDragging) {
        if (Math.abs(deltaX) < 12 && Math.abs(deltaY) < 12) return;
        if (deltaY <= 0 || Math.abs(deltaX) >= Math.abs(deltaY)) {
          touchStart = null;
          return;
        }
        isDragging = true;
        overlay.classList.add('mobile-overlay-dragging');
      }

      event.preventDefault();
      overlay.style.translate = `0 ${Math.max(0, deltaY)}px`;
    }, { passive: false });

    overlay.addEventListener('touchend', (event) => {
      if (!touchStart || !isDragging || !mobileViewport.matches || overlay.hidden) {
        resetDrag();
        return;
      }

      const endingTouch = event.changedTouches[0];
      if (!endingTouch) {
        resetDrag();
        return;
      }

      const deltaY = endingTouch.clientY - touchStart.y;
      if (deltaY >= 120) {
        touchStart = null;
        mobileOverlayCloseAllowed = true;
        try {
          close();
        } finally {
          mobileOverlayCloseAllowed = false;
        }
        return;
      }

      touchStart = null;
      isDragging = false;
      overlay.classList.remove('mobile-overlay-dragging');
      overlay.style.translate = '0 0';
    }, { passive: true });

    overlay.addEventListener('touchcancel', resetDrag, { passive: true });
  };

  enableMobileDragToClose(fullscreen, closeFullscreen);
  enableMobileDragToClose(aboutContainer, closeAbout);
  enableMobileDragToClose(contactContainer, closeContact);

  const openAbout = () => {
    if (!fullscreen.hidden) resetFullscreenState();
    if (!contactContainer.hidden) resetContactState();
    clearOverlayClosing(aboutContainer);
    if (mobileViewport.matches) setHeaderHidden(false);
    aboutContainer.hidden = false;
    setNavLinkActive(aboutLink, true);
    syncOverlayBodyState();
    setCategoryNavActive(false);
    updateUrl('about', {
      overlay: mobileViewport.matches ? 'about' : null,
      push: mobileViewport.matches && !isInitializing
    });
  };

  const openContact = (artwork = null, triggerElement = null) => {
    if (!fullscreen.hidden) resetFullscreenState();
    if (!aboutContainer.hidden) resetAboutState();
    clearOverlayClosing(contactContainer);
    if (mobileViewport.matches) setHeaderHidden(false);
    lastContactTrigger = triggerElement;
    setInquiryArtwork(artwork);
    contactContainer.hidden = false;
    contactContainer.scrollTop = 0;
    setNavLinkActive(contactLink, true);
    syncOverlayBodyState();
    updateUrl('contact', {
      art: artwork?.id ?? null,
      overlay: mobileViewport.matches ? 'contact' : null,
      push: mobileViewport.matches && !isInitializing
    });
    setCategoryNavActive(false);
    (contactNameInput || contactBackButton).focus({ preventScroll: true });
  };

  // --- Fullscreen artwork viewer ---
  const openArtwork = (artworkFigure) => {
    const artwork = artworks.find((item) => String(item.id) === artworkFigure.dataset.artworkId);
    if (!artwork) return;

    if (!aboutContainer.hidden) resetAboutState();
    if (!contactContainer.hidden) resetContactState();
    clearOverlayClosing(fullscreen);
    if (mobileViewport.matches) setHeaderHidden(false);

    lastOpenedArtwork = artworkFigure;
    fullscreenReturnScrollY = window.scrollY;
    fullscreen.replaceChildren(fullscreenBackColumn);

    const thumbnails = document.createElement('div');
    const gallery = document.createElement('div');
    const information = document.createElement('div');
    thumbnails.className = 'fullscreen-thumbnails';
    thumbnails.setAttribute('aria-label', 'Artwork images');
    gallery.className = 'fullscreen-gallery';
    information.className = 'fullscreen-information';

    const imageEntries = [{
      alt: artwork.title,
      sources: [...new Set([
        getWebpImageSource(`./imgs/${artwork.section}/500px/${artwork.file}`),
        getWebpImageSource(`./imgs/${artwork.section}/${artwork.file}`),
        `./imgs/${artwork.section}/500px/${artwork.file}`,
        `./imgs/${artwork.section}/${artwork.file}`
      ])],
      main: true
    }];
    const detailCount = Number(artwork.detail_imgs) || 0;
    for (let imageNumber = 1; imageNumber <= detailCount; imageNumber += 1) {
      imageEntries.push({
        alt: `${artwork.title}, detail ${imageNumber}`,
        sources: getDetailImageSources(artwork, imageNumber),
        main: false
      });
    }

    const imageFigures = [];
    const imageThumbnails = [];
    let activeImageIndex = -1;
    const setActiveImage = (index) => {
      if (index === activeImageIndex) return;
      imageThumbnails[activeImageIndex]?.removeAttribute('aria-current');
      imageThumbnails[index]?.setAttribute('aria-current', 'true');
      activeImageIndex = index;
    };

    imageEntries.forEach((entry, index) => {
      const imageFigure = document.createElement('figure');
      imageFigure.className = 'fullscreen-image';
      imageFigure.id = `fullscreen-image-${index}`;
      imageFigure.append(createViewerImage(
        entry.sources,
        entry.alt,
        'fullscreen-art-image',
        index === 0 ? 'eager' : 'lazy',
        entry.main ? {
          fetchPriority: 'high',
          sizes: '(min-width: 1200px) 58vw, 100vw',
          srcset: `${entry.sources[0]} 500w, ${entry.sources[1]} 1700w`
        } : {}
      ));
      gallery.append(imageFigure);

      const thumbnail = document.createElement('button');
      thumbnail.className = 'fullscreen-thumbnail';
      thumbnail.type = 'button';
      thumbnail.setAttribute('aria-label', index === 0 ? 'Main artwork image' : `View detail ${index}`);
      thumbnail.setAttribute('aria-controls', imageFigure.id);
      thumbnail.append(createViewerImage(
        entry.sources,
        '',
        'fullscreen-thumbnail-image',
        index < 3 ? 'eager' : 'lazy'
      ));
      thumbnail.addEventListener('click', () => {
        setActiveImage(index);
        const imageBounds = imageFigure.getBoundingClientRect();
        const galleryBounds = gallery.getBoundingClientRect();
        const scrollTarget = mobileViewport.matches
          ? { left: gallery.scrollLeft + imageBounds.left - galleryBounds.left }
          : { top: gallery.scrollTop + imageBounds.top - galleryBounds.top - 24 };
        gallery.scrollTo({
          ...scrollTarget,
          behavior: reducedMotion.matches ? 'auto' : 'smooth'
        });
      });

      imageFigures.push(imageFigure);
      imageThumbnails.push(thumbnail);
      thumbnails.append(thumbnail);
    });

    setActiveImage(0);
    gallery.addEventListener('scroll', () => {
      const galleryBounds = gallery.getBoundingClientRect();
      const isHorizontal = mobileViewport.matches;
      const galleryCenter = isHorizontal
        ? galleryBounds.left + gallery.clientWidth / 2
        : galleryBounds.top + gallery.clientHeight / 2;
      let closestIndex = -1;
      let closestDistance = Infinity;

      imageFigures.forEach((imageFigure, index) => {
        if (imageFigure.hidden) return;
        const bounds = imageFigure.getBoundingClientRect();
        const start = isHorizontal ? bounds.left : bounds.top;
        const end = isHorizontal ? bounds.right : bounds.bottom;
        const distance = galleryCenter < start
          ? start - galleryCenter
          : galleryCenter > end
            ? galleryCenter - end
            : 0;
        if (distance < closestDistance) {
          closestIndex = index;
          closestDistance = distance;
        }
      });

      if (closestIndex >= 0) setActiveImage(closestIndex);
    }, { passive: true });

    const title = document.createElement('h1');
    title.className = 'fullscreen-title';
    title.textContent = artwork.title;

    const dimensions = document.createElement('p');
    dimensions.textContent = artwork.dimensions?.replace(/(\d)\s*in\b/i, '$1 in') || '';

    const medium = document.createElement('p');
    medium.textContent = artwork.medium || '';

    const status = document.createElement('p');
    status.className = `fullscreen-status ${artworkFigure.dataset.status}`;
    status.textContent = STATUS_LABELS[artworkFigure.dataset.status] || 'Available';

    information.append(title, dimensions, medium, status);

    if (artworkFigure.dataset.status === 'available' || artworkFigure.dataset.status === 'hold') {
      const inquireLink = document.createElement('a');
      inquireLink.className = 'fullscreen-inquire btn btn-impact';
      inquireLink.href = `?art=${encodeURIComponent(artwork.id)}#contact`;
      inquireLink.textContent = 'inquire';
      inquireLink.addEventListener('click', (event) => {
        event.preventDefault();
        openContact(artwork, inquireLink);
      });
      information.append(inquireLink);
    }

    if (mobileViewport.matches) {
      fullscreen.append(gallery, thumbnails, information);
    } else {
      fullscreen.append(thumbnails, gallery, information);
    }
    fullscreen.hidden = false;
    syncOverlayBodyState();
    updateUrl(currentCategory, {
      subcategory: currentSubcategory,
      art: artwork.id,
      overlay: mobileViewport.matches ? 'fullscreen' : null,
      push: mobileViewport.matches && !isInitializing
    });
    fullscreenBackButton.focus({ preventScroll: true });
  };

  fullscreenBackButton.addEventListener('click', () => closeFullscreen());
  aboutBackButton.addEventListener('click', closeAbout);
  contactBackButton.addEventListener('click', closeContact);
  breadcrumbs.addEventListener('click', () => {
    if (mobileViewport.matches && !fullscreen.hidden) {
      requestOverlayClose(fullscreen, closeFullscreen);
      return;
    }
    document.body.scrollTo({ top: 0, behavior: 'smooth' });
  });
  aboutLink.addEventListener('click', (event) => {
    event.preventDefault();
    openAbout();
  });
  contactLink.addEventListener('click', (event) => {
    event.preventDefault();
    openContact(null, contactLink);
  });
  galleryReturnLink.addEventListener('click', (event) => {
    event.preventDefault();
    if (!aboutContainer.hidden) requestOverlayClose(aboutContainer, closeAbout);
    else if (!contactContainer.hidden) requestOverlayClose(contactContainer, closeContact);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    closeFullscreen();
    closeAbout();
    closeContact();
  });

  // --- Filtering & navigation ---
  const updateSubpageScrollHint = () => {
    const subpages = navigation.querySelector('.category > .active .subpages');
    const hasMoreRight = mobileViewport.matches
      && subpages
      && subpages.scrollLeft + subpages.clientWidth < subpages.scrollWidth - 1;
    navigation.classList.toggle('has-subpage-scroll-hint', Boolean(hasMoreRight));
  };

  navigation.querySelectorAll('.subpages').forEach((subpages) => {
    subpages.addEventListener('scroll', updateSubpageScrollHint, { passive: true });
  });
  window.addEventListener('resize', updateSubpageScrollHint);

  const filterArtworks = (category, subcategory = 'all') => {
    currentCategory = category;
    currentSubcategory = subcategory;
    const visibleArtworks = [];

    artworksContainer.querySelectorAll('.artwork').forEach((artwork) => {
      const isVisible = artwork.dataset.section === category
        && (subcategory === 'all' || artwork.dataset.subsection === subcategory)
        && (!showAvailableOnly || artwork.dataset.available === 'true');
      artwork.classList.remove('is-filter-entering');
      artwork.hidden = !isVisible;
      if (isVisible) visibleArtworks.push(artwork);
    });
    artworksEmptyState.hidden = visibleArtworks.length > 0;

    if (!reducedMotion.matches && visibleArtworks.length) {
      void artworksContainer.offsetWidth;
      visibleArtworks.forEach((artwork) => {
        const image = artwork.querySelector('img');
        if (!image) return;
        image.classList.remove('is-view-switch');
        if (image.complete && image.naturalWidth > 0) {
          image.classList.add('is-loaded');
          artwork.classList.add('is-loaded', 'is-filter-entering');
        }
      });
    }

    categoryLinks.forEach((link) => {
      const isActive = link.dataset.category === category;
      const categoryItem = link.closest('li');
      categoryItem.classList.toggle('active', isActive);
      if (isActive) {
        link.setAttribute('aria-current', 'page');
      } else {
        link.removeAttribute('aria-current');
      }

      categoryItem.querySelectorAll('.subpages a[data-subcategory]').forEach((subcategoryLink) => {
        const isSelected = isActive && subcategoryLink.dataset.subcategory === subcategory;
        subcategoryLink.closest('li').classList.toggle('active', isSelected);
        if (isSelected) {
          subcategoryLink.setAttribute('aria-current', 'true');
        } else {
          subcategoryLink.removeAttribute('aria-current');
        }
      });
    });

    const activeCategory = categoryLinks.find((link) => link.dataset.category === category);
    const activeSubcategory = activeCategory?.parentElement.querySelector(
      `.subpages a[data-subcategory="${subcategory}"]`
    );
    if (activeCategory && breadcrumbs) {
      breadcrumbs.textContent = `sqkz · ${category} · ${activeSubcategory?.textContent.trim() ?? 'View All'}`;
    }

    updateUrl(category, { subcategory });
    updateSubpageScrollHint();
  };

  const selectCategoryFilter = (category, subcategory = 'all') => {
    closeFullscreen();
    closeAbout();
    closeContact();
    filterArtworks(category, subcategory);
  };

  categoryLinks.forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      selectCategoryFilter(link.dataset.category, 'all');
    });
  });

  subcategoryLinks.forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      selectCategoryFilter(link.dataset.category, link.dataset.subcategory);
    });
  });

  availableOnlyButton.addEventListener('click', () => {
    showAvailableOnly = !showAvailableOnly;
    availableOnlyButton.setAttribute('aria-pressed', String(showAvailableOnly));
    filterArtworks(currentCategory, currentSubcategory);
  });

  resetArtworkFiltersButton.addEventListener('click', () => {
    showAvailableOnly = false;
    availableOnlyButton.setAttribute('aria-pressed', 'false');
    filterArtworks(currentCategory, 'all');
  });

  const setImageView = (showDetails) => {
    showDetailImages = showDetails;
    mainImageViewButton.setAttribute('aria-pressed', String(!showDetails));
    detailImageViewButton.setAttribute('aria-pressed', String(showDetails));

    artworksContainer.querySelectorAll('.artwork img').forEach((image) => {
      const detailSources = JSON.parse(image.dataset.detailSources);
      image.closest('.artwork')?.classList.remove('is-filter-entering');
      image.classList.add('is-view-switch');

      if (showDetails && detailSources.length && image.dataset.detailUnavailable !== 'true') {
        const bounds = image.closest('.artwork').getBoundingClientRect();
        if (bounds.bottom > 0 && bounds.top < window.innerHeight) {
          image.loading = 'eager';
          image.fetchPriority = 'high';
        }
        image.removeAttribute('srcset');
        image.dataset.detailIndex = '0';
        setImageSource(image, detailSources[0]);
      } else {
        image.dataset.detailIndex = '-1';
        image.srcset = image.dataset.mainSrcset;
        setImageSource(image, image.dataset.mainSrc);
      }
    });
  };

  mainImageViewButton.addEventListener('click', () => setImageView(false));
  detailImageViewButton.addEventListener('click', () => setImageView(true));

  // --- Grid size slider ---
  const desktopColumnSpans = [1, 2, 3, 4, 6, 12];
  const mobileColumnSpans = [1, 2, 4];
  const getColumnSpans = () => (mobileViewport.matches ? mobileColumnSpans : desktopColumnSpans);
  let activeColumnSpans = getColumnSpans();
  let currentGridSizeIndex = -1;

  gridSizeSlider.min = '0';
  gridSizeSlider.max = String(activeColumnSpans.length - 1);
  gridSizeSlider.step = '1';
  if (mobileViewport.matches) gridSizeSlider.value = '1';

  const updateGridSize = (animate = true) => {
    const gridSizeIndex = Math.max(
      0,
      Math.min(activeColumnSpans.length - 1, Math.round(Number(gridSizeSlider.value)))
    );
    gridSizeDecreaseButton.disabled = gridSizeIndex === 0;
    gridSizeIncreaseButton.disabled = gridSizeIndex === activeColumnSpans.length - 1;
    if (gridSizeIndex === currentGridSizeIndex) return;
    currentGridSizeIndex = gridSizeIndex;

    const visibleArtworks = [...artworksContainer.querySelectorAll('.artwork:not([hidden])')];
    const initialRects = animate && !reducedMotion.matches
      ? new Map(visibleArtworks.map((artwork) => {
        artwork.getAnimations().forEach((animation) => animation.cancel());
        return [artwork, artwork.getBoundingClientRect()];
      }))
      : null;

    const columnSpan = activeColumnSpans[gridSizeIndex];
    artworksContainer.style.setProperty('--artwork-span', String(columnSpan));
    const mobileColumnCount = Math.floor(4 / columnSpan);
    gridSizeSlider.setAttribute(
      'aria-valuetext',
      mobileViewport.matches
        ? `${mobileColumnCount} column${mobileColumnCount === 1 ? '' : 's'}`
        : `span ${columnSpan}`
    );

    if (!initialRects) return;

    requestAnimationFrame(() => {
      visibleArtworks.forEach((artwork) => {
        const first = initialRects.get(artwork);
        const last = artwork.getBoundingClientRect();
        if (!first || !last.width || !last.height) return;

        const translateX = first.left - last.left;
        const translateY = first.top - last.top;
        const scaleX = first.width / last.width;
        const scaleY = first.height / last.height;
        if (Math.abs(translateX) < 1 && Math.abs(translateY) < 1
          && Math.abs(scaleX - 1) < 0.01 && Math.abs(scaleY - 1) < 0.01) return;

        artwork.animate([
          {
            transform: `translate(${translateX}px, ${translateY}px) scale(${scaleX}, ${scaleY})`,
            transformOrigin: 'top left'
          },
          { transform: 'none', transformOrigin: 'top left' }
        ], {
          duration: 400,
          easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)'
        });
      });
    });
  };

  const syncGridSizeScale = () => {
    const nextColumnSpans = getColumnSpans();
    if (nextColumnSpans === activeColumnSpans) return;

    const currentRange = activeColumnSpans.length - 1;
    const normalizedValue = currentRange > 0 ? Number(gridSizeSlider.value) / currentRange : 0;
    activeColumnSpans = nextColumnSpans;
    gridSizeSlider.min = '0';
    gridSizeSlider.max = String(activeColumnSpans.length - 1);
    gridSizeSlider.step = '1';
    gridSizeSlider.value = String(Math.round(normalizedValue * (activeColumnSpans.length - 1)));
    currentGridSizeIndex = -1;
    updateGridSize(false);
  };

  window.addEventListener('resize', syncGridSizeScale);
  const stepGridSize = (step) => {
    const currentIndex = Math.round(Number(gridSizeSlider.value));
    const nextIndex = Math.max(0, Math.min(activeColumnSpans.length - 1, currentIndex + step));
    if (nextIndex === currentIndex) return;
    gridSizeSlider.value = String(nextIndex);
    gridSizeSlider.dispatchEvent(new Event('input', { bubbles: true }));
  };
  gridSizeDecreaseButton.addEventListener('click', () => stepGridSize(-1));
  gridSizeIncreaseButton.addEventListener('click', () => stepGridSize(1));
  gridSizeSlider.addEventListener('input', () => updateGridSize());
  gridSizeSlider.addEventListener('change', () => {
    gridSizeSlider.value = String(Math.round(Number(gridSizeSlider.value)));
  });
  gridSizeSlider.addEventListener('keydown', (event) => {
    const currentIndex = Math.round(Number(gridSizeSlider.value));
    const keyIncrements = {
      ArrowRight: 1,
      ArrowUp: 1,
      ArrowLeft: -1,
      ArrowDown: -1,
      PageUp: 2,
      PageDown: -2
    };
    let nextIndex;
    if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = activeColumnSpans.length - 1;
    else if (Object.hasOwn(keyIncrements, event.key)) nextIndex = currentIndex + keyIncrements[event.key];
    else return;

    event.preventDefault();
    gridSizeSlider.value = String(Math.max(0, Math.min(activeColumnSpans.length - 1, nextIndex)));
    gridSizeSlider.dispatchEvent(new Event('input', { bubbles: true }));
  });
  updateGridSize(false);

  // --- Initialization & status toast ---
  const initialHash = window.location.hash;
  const searchParams = new URLSearchParams(window.location.search);
  const initialArtId = searchParams.get('art');
  const requestedArtwork = initialArtId !== null
    ? artworks.find((item) => String(item.id) === initialArtId) ?? null
    : null;
  const subcategoryFromUrl = searchParams.get('subcategory');
  const selectedCategory = document.querySelector('.category > li.active > a[data-category]')?.dataset.category;
  const selectedSubcategory = document.querySelector(
    '.category > li.active .subpages li.active > a[data-subcategory]'
  )?.dataset.subcategory;
  const categoryFromUrl = categoryLinks.find(
    (link) => link.dataset.category === initialHash.slice(1)
  )?.dataset.category;
  const validSubcategoryFromUrl = Boolean(categoryFromUrl && subcategoryLinks.some(
    (link) => link.dataset.category === categoryFromUrl && link.dataset.subcategory === subcategoryFromUrl
  ));

  const fullscreenArtwork = initialHash === '#contact' || initialHash === '#about'
    ? null
    : requestedArtwork;
  const fullscreenArtworkFigure = fullscreenArtwork
    ? Array.from(artworksContainer.querySelectorAll('.artwork')).find(
      (figure) => figure.dataset.artworkId === String(fullscreenArtwork.id)
    ) ?? null
    : null;
  const initialCategory = fullscreenArtworkFigure
    ? fullscreenArtwork.section
    : categoryFromUrl ?? selectedCategory;
  const initialSubcategory = fullscreenArtworkFigure
    ? String(fullscreenArtwork.subsection)
    : categoryFromUrl
      ? (validSubcategoryFromUrl ? subcategoryFromUrl : 'all')
      : selectedSubcategory ?? 'all';

  if (initialCategory) filterArtworks(initialCategory, initialSubcategory);
  if (initialHash === '#contact') {
    openContact(requestedArtwork);
  } else if (initialHash === '#about') {
    openAbout();
  } else if (fullscreenArtworkFigure) {
    openArtwork(fullscreenArtworkFigure);
  }
  isInitializing = false;

  // --- Spam protection: set JS token and load timestamp on the contact form ---
  // Bots that don't execute JS will submit empty values, which PHP rejects.
  (() => {
    const tokenField = document.getElementById('form_token');
    const tsField = document.getElementById('form_ts');
    if (tokenField && tsField) {
      const now = new Date();
      const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const dateStamp = `${weekdays[now.getUTCDay()]} ${months[now.getUTCMonth()]} ${now.getUTCDate()} ${now.getUTCFullYear()}`;
      const raw = [...location.host].reverse().join('') + dateStamp;
      tokenField.value = btoa(raw);
      tsField.value = Date.now();
    }
  })();

  const STATUS_MESSAGES = {
    sent: 'Your message was sent. Thank you for your interest! ♥',
    error: 'There was a problem sending your message. Please try again.'
  };
  const submissionStatus = searchParams.get('status');
  if (statusMessage && Object.hasOwn(STATUS_MESSAGES, submissionStatus)) {
    statusMessage.textContent = STATUS_MESSAGES[submissionStatus];
    statusMessage.dataset.status = submissionStatus;
    statusMessage.hidden = false;
    requestAnimationFrame(() => statusMessage.classList.add('is-visible'));
    window.setTimeout(() => {
      statusMessage.classList.remove('is-visible');
      window.setTimeout(() => { statusMessage.hidden = true; }, 300);
    }, 4500);
  }
})();
