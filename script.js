(() => {
  const header = document.getElementById('header');
  const burger = document.getElementById('burger');
  const menu = document.getElementById('menu');
  const links = menu ? menu.querySelectorAll('a') : [];

  // Controla abertura e fechamento do menu mobile
  const setMenu = (open) => {
    if (!menu || !burger || !header) return;
    menu.classList.toggle('open', open);
    header.classList.toggle('menu-open', open);
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
  };

  if (burger) {
    burger.addEventListener('click', () => setMenu(!menu.classList.contains('open')));
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') setMenu(false);
  });

  // Aplica fundo mais intenso e sombra no cabeçalho ao rolar
  const onScroll = () => {
    if (!header) return;
    header.classList.toggle('scrolled', window.scrollY > 20);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Rolagem suave para âncoras internas
  document.querySelectorAll('a[href^="#"]').forEach((a) => {
    a.addEventListener('click', (e) => {
      const href = a.getAttribute('href');
      if (!href || href === '#') return;
      const target = document.querySelector(href);
      if (!target) return;
      e.preventDefault();
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({
        behavior: reduce ? 'auto' : 'smooth',
        block: 'start',
      });
      setMenu(false);
    });
  });

  // Destaca no menu a seção atualmente visível na tela
  const sections = [...links]
    .map((l) => document.querySelector(l.getAttribute('href')))
    .filter(Boolean);

  if (sections.length > 0) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) {
            links.forEach((l) =>
              l.classList.toggle('active', l.getAttribute('href') === '#' + en.target.id),
            );
          }
        });
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );
    sections.forEach((s) => io.observe(s));
  }

  // =========================================================================
  // VITRINE DINÂMICA VIA GOOGLE SHEETS (COM FALLBACK SEGURO PARA dados.js)
  // =========================================================================

  // Pode usar o link de publicação CSV (.../pub?output=csv) ou link normal da planilha
  const SHEET_URL =
    'https://docs.google.com/spreadsheets/d/1ODowfNw5TzViRAQWKkJ9ebTb8i-L3nHkwSqqg32C9Yg/edit?usp=sharing';

  const portfolioGrid = document.getElementById('portfolioGrid');
  const portfolioCount = document.getElementById('portfolioCount');
  const filterButtons = document.querySelectorAll('.filter-btn');

  const dadosLocais =
    typeof VITRINE_ITENS !== 'undefined' && Array.isArray(VITRINE_ITENS) ? [...VITRINE_ITENS] : [];

  let itensCatalogo = [...dadosLocais];
  let categoriaAtual = 'todos';

  // Transforma URL de edição do Google Sheets em exportação CSV quando necessário
  const obterUrlCSV = (url) => {
    if (!url) return '';
    const limpa = url.trim();
    if (limpa.includes('output=csv') || limpa.includes('format=csv')) {
      return limpa;
    }
    const matchId = limpa.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    if (matchId) {
      return `https://docs.google.com/spreadsheets/d/${matchId[1]}/export?format=csv`;
    }
    return limpa;
  };

  // Limpa espaços/quebras de linha e converte links do Google Drive para URL direta
  const normalizarLinkFoto = (url) => {
    if (!url) return '';
    const limpo = url.replace(/\s+/g, '').trim();
    const matchDrive =
      limpo.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) || limpo.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (matchDrive && limpo.includes('drive.google.com')) {
      return `https://lh3.googleusercontent.com/d/${matchDrive[1]}`;
    }
    return limpo;
  };

  // Faz o parse de linha CSV suportando vírgula (,) ou ponto e vírgula (;)
  const parseLinhaCSV = (linha, separador = ',') => {
    const colunas = [];
    let atual = '';
    let dentroAspas = false;

    for (let i = 0; i < linha.length; i++) {
      const char = linha[i];
      if (char === '"') {
        if (dentroAspas && linha[i + 1] === '"') {
          atual += '"';
          i++;
        } else {
          dentroAspas = !dentroAspas;
        }
      } else if (char === separador && !dentroAspas) {
        colunas.push(atual.trim());
        atual = '';
      } else {
        atual += char;
      }
    }
    colunas.push(atual.trim());
    return colunas;
  };

  // Remove acentos e caracteres especiais para comparar cabeçalhos com segurança
  const normalizarChave = (texto) =>
    (texto || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');

  // Busca dados da planilha sem nunca apagar os itens locais se algo falhar
  const carregarPlanilha = async () => {
    const csvUrl = obterUrlCSV(SHEET_URL);
    if (!csvUrl) return;

    try {
      const separadorUrl = csvUrl.includes('?') ? '&' : '?';
      const resposta = await fetch(`${csvUrl}${separadorUrl}t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (!resposta.ok) {
        throw new Error(`HTTP ${resposta.status}`);
      }

      const textoCSV = await resposta.text();

      // Se recebeu HTML em vez de CSV (ex.: planilha privada), aborta e mantém dados locais
      if (/^\s*<!doctype html|<html/i.test(textoCSV)) {
        throw new Error('A planilha não retornou CSV público');
      }

      const linhas = textoCSV.split(/\r?\n/).filter((l) => l.trim() !== '');
      if (linhas.length < 2) return;

      const delim = linhas[0].includes(';') && !linhas[0].includes(',') ? ';' : ',';
      const cabecalhos = parseLinhaCSV(linhas[0], delim).map(normalizarChave);

      const idxTitulo = cabecalhos.indexOf('titulo');
      const idxCategoria = cabecalhos.indexOf('categoria');
      const idxResumo = cabecalhos.findIndex((c) => ['resumo', 'descricao'].includes(c));
      const idxDetalhes = cabecalhos.indexOf('detalhes');
      const idxFoto = cabecalhos.findIndex((c) => ['linkfoto', 'foto', 'imagem'].includes(c));
      const idxGaleria = cabecalhos.findIndex((c) => ['galeria', 'fotos', 'album'].includes(c));
      const idxOrdem = cabecalhos.indexOf('ordem');

      if (idxTitulo === -1 || idxFoto === -1) {
        throw new Error('Colunas "Titulo" ou "LinkFoto" não encontradas na planilha');
      }

      const novosItens = linhas
        .slice(1)
        .map((linha) => {
          const cols = parseLinhaCSV(linha, delim);
          const titulo = (cols[idxTitulo] || '').trim();
          const categoriaBruta = (idxCategoria !== -1 ? cols[idxCategoria] : 'cordas') || 'cordas';
          const categoria = categoriaBruta
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim();
          const resumo = idxResumo !== -1 ? (cols[idxResumo] || '').trim() : '';
          const detalhes = idxDetalhes !== -1 ? (cols[idxDetalhes] || '').trim() : '';
          const imagem = normalizarLinkFoto(cols[idxFoto] || '');
          const ordem = idxOrdem !== -1 && cols[idxOrdem] ? Number(cols[idxOrdem]) : 999;

          // Lê links extras da coluna "Galeria" separados por "|" e monta o álbum completo
          const extrasRaw = idxGaleria !== -1 ? cols[idxGaleria] || '' : '';
          const extras = extrasRaw
            .split('|')
            .map((u) => normalizarLinkFoto(u))
            .filter(Boolean);
          const imagens = [imagem, ...extras].filter(Boolean);

          return {
            titulo,
            categoria: categoria || 'cordas',
            categoriaLabel:
              categoriaBruta.trim().charAt(0).toUpperCase() + categoriaBruta.trim().slice(1),
            resumo,
            detalhes,
            imagem,
            imagens,
            alt: titulo,
            ordem: Number.isNaN(ordem) ? 999 : ordem,
          };
        })
        .filter((item) => item.titulo && item.imagem)
        .sort((a, b) => a.ordem - b.ordem);

      if (novosItens.length > 0) {
        itensCatalogo = novosItens;
        renderVitrine(categoriaAtual);
      }
    } catch (erro) {
      // Mantém os dados locais intactos para que o catálogo nunca fique vazio
      console.warn('Planilha indisponível no momento; mantendo catálogo local:', erro.message);
      if (itensCatalogo.length === 0 && dadosLocais.length > 0) {
        itensCatalogo = [...dadosLocais];
        renderVitrine(categoriaAtual);
      }
    }
  };

  // =========================================================================
  // MODAL DE DETALHES COM ÁLBUM / CARROSSEL DE FOTOS
  // =========================================================================

  const workModal = document.getElementById('workModal');
  const modalClose = document.getElementById('modalClose');
  const modalImg = document.getElementById('modalImg');
  const modalCategory = document.getElementById('modalCategory');
  const modalTitle = document.getElementById('modalTitle');
  const modalSummary = document.getElementById('modalSummary');
  const modalDetails = document.getElementById('modalDetails');
  const modalWhatsapp = document.getElementById('modalWhatsapp');
  const modalPrev = document.getElementById('modalPrev');
  const modalNext = document.getElementById('modalNext');
  const modalCounter = document.getElementById('modalCounter');

  let fotosModal = [];
  let indiceFotoAtual = 0;

  // Atualiza a foto visível, as setas de navegação e o contador (ex.: 1 / 3)
  const atualizarFotoModal = () => {
    if (!modalImg || fotosModal.length === 0) return;

    const total = fotosModal.length;
    indiceFotoAtual = ((indiceFotoAtual % total) + total) % total;

    modalImg.src = fotosModal[indiceFotoAtual];
    modalImg.alt = `${modalTitle ? modalTitle.textContent : 'Trabalho'} — foto ${indiceFotoAtual + 1} de ${total}`;

    const temMaisDeUma = total > 1;
    if (modalPrev) modalPrev.classList.toggle('is-hidden', !temMaisDeUma);
    if (modalNext) modalNext.classList.toggle('is-hidden', !temMaisDeUma);
    if (modalCounter) {
      modalCounter.textContent = `${indiceFotoAtual + 1} / ${total}`;
      modalCounter.classList.toggle('is-hidden', !temMaisDeUma);
    }
  };

  const abrirModal = (item) => {
    if (!workModal) return;

    fotosModal =
      Array.isArray(item.imagens) && item.imagens.length > 0
        ? item.imagens
        : [item.imagem].filter(Boolean);
    indiceFotoAtual = 0;

    if (modalCategory) modalCategory.textContent = item.categoriaLabel || item.categoria;
    if (modalTitle) modalTitle.textContent = item.titulo;
    if (modalSummary) modalSummary.textContent = item.resumo;
    if (modalDetails) {
      modalDetails.textContent =
        item.detalhes ||
        'Serviço realizado com avaliação individual, ajuste técnico e conferência final na bancada.';
    }
    if (modalWhatsapp) {
      const msg = encodeURIComponent(
        `Olá! Vi o trabalho "${item.titulo}" no seu catálogo e gostaria de saber mais.`,
      );
      modalWhatsapp.href = `https://wa.me/5542999528768?text=${msg}`;
    }

    atualizarFotoModal();
    workModal.classList.add('open');
    workModal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  };

  const fecharModal = () => {
    if (!workModal) return;
    workModal.classList.remove('open');
    workModal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    fotosModal = [];
    indiceFotoAtual = 0;
  };

  if (modalPrev) {
    modalPrev.addEventListener('click', (e) => {
      e.stopPropagation();
      indiceFotoAtual -= 1;
      atualizarFotoModal();
    });
  }

  if (modalNext) {
    modalNext.addEventListener('click', (e) => {
      e.stopPropagation();
      indiceFotoAtual += 1;
      atualizarFotoModal();
    });
  }

  if (modalClose) modalClose.addEventListener('click', fecharModal);
  if (workModal) {
    workModal.addEventListener('click', (e) => {
      if (e.target.hasAttribute('data-close-modal')) fecharModal();
    });
  }

  document.addEventListener('keydown', (e) => {
    if (!workModal?.classList.contains('open')) return;
    if (e.key === 'Escape') fecharModal();
    if (e.key === 'ArrowLeft' && fotosModal.length > 1) {
      indiceFotoAtual -= 1;
      atualizarFotoModal();
    }
    if (e.key === 'ArrowRight' && fotosModal.length > 1) {
      indiceFotoAtual += 1;
      atualizarFotoModal();
    }
  });

  // Observa os cards para animar entrada suave ao rolar a página
  const revealObserver = new IntersectionObserver(
    (entries, obs) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          obs.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.08 },
  );

  // Renderiza os cards da vitrine e atualiza o contador
  const renderVitrine = (categoriaAtiva = 'todos') => {
    categoriaAtual = categoriaAtiva;
    if (!portfolioGrid) return;

    const filtrados =
      categoriaAtiva === 'todos'
        ? itensCatalogo
        : itensCatalogo.filter((item) => item.categoria === categoriaAtiva);

    if (portfolioCount) {
      const total = filtrados.length;
      portfolioCount.textContent =
        total === 1 ? '1 trabalho exibido' : `${total} trabalhos exibidos`;
    }

    if (filtrados.length === 0) {
      portfolioGrid.innerHTML =
        '<p class="portfolio-count">Nenhum trabalho encontrado nessa categoria no momento.</p>';
      return;
    }

    portfolioGrid.innerHTML = filtrados
      .map(
        (item, index) => `
          <figure class="work reveal is-visible" data-index="${index}" tabindex="0" role="button" aria-label="Ver detalhes de ${item.titulo}">
            <div class="thumb">
              <span class="work-badge">${item.categoriaLabel || item.categoria}</span>
              <span class="work-expand" aria-hidden="true"><i class="fa-solid fa-expand"></i></span>
              <img
                src="${item.imagem}"
                alt="${item.alt}"
                loading="lazy"
                onerror="this.onerror=null; this.src='img/guitarra.webp';"
              />
              <figcaption class="overlay">
                <strong>${item.titulo}</strong>
                <span>${item.resumo}</span>
              </figcaption>
            </div>
          </figure>
        `,
      )
      .join('');

    portfolioGrid.querySelectorAll('.work').forEach((cardEl) => {
      const item = filtrados[Number(cardEl.dataset.index)];
      cardEl.addEventListener('click', () => abrirModal(item));
      cardEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          abrirModal(item);
        }
      });
      revealObserver.observe(cardEl);
    });
  };

  // Liga os eventos dos botões de filtro
  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      filterButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      renderVitrine(btn.dataset.filter || 'todos');
    });
  });

  // Renderiza imediatamente os dados locais e depois tenta sincronizar com a planilha
  renderVitrine('todos');
  carregarPlanilha();
})();
