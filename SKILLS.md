# Otel Yönetim Sistemi — beceriler ve indirme kaynakları

**Son güncelleme:** 6 Aralık 2026. Bu dosya, projede kullanılan ve bu proje için indirilen becerilerin kaydıdır. Uygulamanın güncel durumunu [PROJECT_HANDOFF.md](PROJECT_HANDOFF.md), çalışma ve alt ajan raporlama kurallarını [AGENTS.md](AGENTS.md) açıklar.

## Beceri kataloğu

**14 harici beceri** bu bilgisayarda Codex kullanıcı dizinine kuruldu. Tablodaki bağlantılar kullanılan GitHub commit’lerine sabitlenmiştir. Bir GitHub ZIP’i tüm depoyu içerir. Kurulumda belirtilen beceri klasörünün tamamını, içindeki `SKILL.md`, referanslar ve yardımcı dosyalarla birlikte al.

| Beceri | Projedeki kullanım | Kaynak ve indirme |
|---|---|---|
| `node-testing` | Hedef 2 ve 3’te test yaklaşımı. Mevcut `node:test` kullanıldı. | [Beceri klasörü](https://github.com/Paldom/node-skills/tree/6dca4a3cd4b3be4e6d6beea7b04c50a9420b5b13/skills/node-testing) · [ZIP](https://codeload.github.com/Paldom/node-skills/zip/6dca4a3cd4b3be4e6d6beea7b04c50a9420b5b13) · `skills/node-testing` |
| `design-taste-frontend` | `DESIGN.md` için tipografi ve hizalama. Hedef 7’de arayüz. | [Beceri klasörü](https://github.com/Leonxlnx/taste-skill/tree/952435f63acece7d2fcb4b4d3c1786c1c43603e0/skills/taste-skill) · [ZIP](https://codeload.github.com/Leonxlnx/taste-skill/zip/952435f63acece7d2fcb4b4d3c1786c1c43603e0) · `skills/taste-skill` |
| `impeccable` | `DESIGN.md` için operasyon ekranı ve erişilebilirlik. Hedef 7’de görsel inceleme. | [Beceri klasörü](https://github.com/pbakaus/impeccable/tree/b5394650b94dbf5e6d03baa8765070bff6aa8d86/.agents/skills/impeccable) · [ZIP](https://codeload.github.com/pbakaus/impeccable/zip/b5394650b94dbf5e6d03baa8765070bff6aa8d86) · `.agents/skills/impeccable` |
| `hallmark` | `DESIGN.md` için ortak görsel kurallar. Hedef 7’de bileşen uyumu. | [Beceri klasörü](https://github.com/Nutlope/hallmark/tree/04977e15f3dfd6ee4b74c887dac3eb52665d6c92/skills/hallmark) · [ZIP](https://codeload.github.com/Nutlope/hallmark/zip/04977e15f3dfd6ee4b74c887dac3eb52665d6c92) · `skills/hallmark` |
| `jury` | `DESIGN.md` için tarayıcı test ölçütleri. Canlı panel incelemesi Hedef 7’de. | [Beceri klasörü](https://github.com/juliobsz/skills/tree/65131d38dc5206b7cac77464fe98b40137d1a5fc/jury) · [ZIP](https://codeload.github.com/juliobsz/skills/zip/65131d38dc5206b7cac77464fe98b40137d1a5fc) · `jury` |
| `awwwards` | Kurulu. Görsel kalite ve kullanım kolaylığı incelemesinde kullanılabilir. | [Beceri klasörü](https://github.com/juliobsz/skills/tree/65131d38dc5206b7cac77464fe98b40137d1a5fc/awwwards) · [ZIP](https://codeload.github.com/juliobsz/skills/zip/65131d38dc5206b7cac77464fe98b40137d1a5fc) · `awwwards` |
| `clone-site`, `dom-clone`, `remix-site`, `shader-extract` | Kurulu. Projenin kendi arayüzünü veya izinli referansları inceleme. Her alt klasörü beceri adına göre ayrı kopyala. | [Beceri klasörü](https://github.com/cth9191/site-clone/tree/f01d396b64afa07870c6fc6757a35b92993791e2/skills) · [ZIP](https://codeload.github.com/cth9191/site-clone/zip/f01d396b64afa07870c6fc6757a35b92993791e2) · `skills` |
| `oil-motion` | Kurulu. Etkileşimli video malzemesi gerekirse. | [Beceri klasörü](https://github.com/oil-oil/oil-motion/tree/ac8e5a945ea7b0835066250952ba976b15044c85) · [ZIP](https://codeload.github.com/oil-oil/oil-motion/zip/ac8e5a945ea7b0835066250952ba976b15044c85) · depo kökü |
| `animate` | Kurulu. Eğitim veya proje sunum videosu gerekirse. | [Beceri klasörü](https://github.com/cth9191/animate/tree/7e5eb56feb2dd573f890e1b7b34748af43d58263/plugins/animate/skills/animate) · [ZIP](https://codeload.github.com/cth9191/animate/zip/7e5eb56feb2dd573f890e1b7b34748af43d58263) · `plugins/animate/skills/animate` |
| `blender-to-web` | Kurulu. Blender varlığını web’e taşıma gerekirse. | [Beceri klasörü](https://github.com/cth9191/blender-to-web/tree/b591a0ab512c37c05ba9b8ea2168b66104bc9115) · [ZIP](https://codeload.github.com/cth9191/blender-to-web/zip/b591a0ab512c37c05ba9b8ea2168b66104bc9115) · depo kökü |
| `blueprint` | Kurulu. Oda veya kat planından 3D görselleştirme gerekirse. | [Beceri klasörü](https://github.com/Nyxera0x/blueprint/tree/2d3463e42de902bef64157fdfb0dc1d09790b740) · [ZIP](https://codeload.github.com/Nyxera0x/blueprint/zip/2d3463e42de902bef64157fdfb0dc1d09790b740) · depo kökü |

### Kurulum ve yayın sırasında kullanılan yardımcılar

- **`playwright`** Müşteri ekranı ve personel panelinin gerçek Edge tarayıcısında denenmesinde kullanıldı. Çalıştırma aracı `@playwright/cli@0.1.25`. Başka ajan için Microsoft’un yayımladığı `playwright-cli` beceri klasörünü al veya kurulum komutunu kullan. [Beceri klasörü](https://github.com/microsoft/playwright-cli/tree/main/skills/playwright-cli) · [Araç ve kurulum](https://github.com/microsoft/playwright-cli#installing-skills)

- **`security-best-practices`** AntiGravity değişikliklerinin Express, tarayıcı JavaScript’i ve dağıtım güvenliği denetiminde kullanıldı. Yerel `SKILL.md` içeriği sabit GitHub sürümüyle eşleşiyor. Beceri klasörünü `skills/.curated/security-best-practices` yolundan taşı. [Kaynak](https://github.com/openai/skills/tree/49f948faa9258a0c61caceaf225e179651397431/skills/.curated/security-best-practices) · [Sabit sürüm ZIP](https://codeload.github.com/openai/skills/zip/49f948faa9258a0c61caceaf225e179651397431)

- **`skill-installer`** Codex’in yerleşik kurulum becerisi. GitHub becerilerini bu bilgisayarda indirmek için kullanıldı. Açık kaynak klasöründeki `scripts/install-skill-from-github.py` aracını `--repo`, `--ref`, `--path` ve gerekiyorsa `--name` ile çalıştırabilirsin. Antigravity proje klasöründe elle kopyalama da yeterli. [OpenAI kaynak klasörü](https://github.com/openai/skills/tree/main/skills/.system/skill-installer)
- **`vercel-cli`** Codex Vercel eklentisinin 0.54.1 sürümündeki beceri yayın planı hazırlanırken incelendi. Vercel yayını Hedef 8’de yapılacak. Aşağıdaki açık kaynak klasörü diğer ajanlar için taşınabilir Vercel rehberidir. Makinedeki eklenti sürümü ile açık kaynak sürümü farklı olabilir. [Vercel kaynak klasörü](https://github.com/vercel/vercel-plugin/tree/main/skills/vercel-cli) · [Kurulum seçenekleri](https://github.com/vercel/vercel-plugin#readme)

### Referans olarak indirilen kaynaklar

| Kaynak | Yerel kopya ve kullanım | İndir |
|---|---|---|
| Awesome DESIGN.md | IBM ve Stripe tasarım notları. Otelin kendi kurallarını belgeleme biçimi için. | [Sabit sürüm ZIP](https://codeload.github.com/VoltAgent/awesome-design-md/zip/fcc70284932276d085f01ef9f83edde90b1258cb) · [Seçili kaynak dosyaları](https://github.com/VoltAgent/awesome-design-md/tree/fcc70284932276d085f01ef9f83edde90b1258cb/design-md) |
| React Bits | README ve FadeContent örneği. Etkileşim fikri için. Panel düz JavaScript ve CSS kullanır. | [Sabit sürüm ZIP](https://codeload.github.com/DavidHDev/react-bits/zip/249231e58bac4a16e209634509ace340beab6e6e) · [FadeContent örneği](https://github.com/DavidHDev/react-bits/blob/249231e58bac4a16e209634509ace340beab6e6e/src/content/Animations/FadeContent/FadeContent.jsx) |
| AnyMachine | README ve PIPELINE. Mekanizma modelleme gerektiğinde teknik referans. | [Sabit sürüm ZIP](https://codeload.github.com/apekshik/anymachine/zip/d7b9bbdba880cad7ea654f561956b08ac1252d23) · [Çalışma akışı](https://github.com/apekshik/anymachine/blob/d7b9bbdba880cad7ea654f561956b08ac1252d23/PIPELINE.md) |

Bu üç kaynak birer referans deposu. İndirilen altı dosya bu bilgisayarda kullanıcı profilindeki `.codex/references/otel-web-design` klasöründe. Uygulamanın paketleri `package.json` ve `package-lock.json` üzerinden yönetilir.

## Antigravity ve Claude Code’a taşıma

1. Güncel otel projesi klasörünü aç. [Ajan devir bölümünden](PROJECT_HANDOFF.md#antigravity-veya-claude-code-ile-devral) başlangıç mesajını al. İlgili becerileri aşağıdaki adımla taşı. Arayüz işinde `DESIGN.md` de okunur.
2. Antigravity için her beceri `.agents/skills/<beceri>/SKILL.md` altında bulunmalı. Claude Code için proje yolu `.claude/skills/<beceri>/SKILL.md`. Destek dosyalarını beceriyle birlikte taşı. [Antigravity](https://antigravity.google/docs/skills) · [Claude Code](https://code.claude.com/docs/en/skills)
3. Aynı Windows bilgisayarda aşağıdaki komutu proje kökünden çalıştırabilirsin. Başka bir bilgisayarda tablodaki ZIP’leri kullanıp belirtilen klasörleri aynı hedefe kopyala. `skills/taste-skill` klasörünün hedef adı `design-taste-frontend`.

```powershell
$sourceRoot = Join-Path $env:USERPROFILE '.codex/skills'
$targetRoot = Join-Path (Get-Location) '.agents/skills' # Claude Code için .claude/skills
$skills = @(
  'node-testing', 'design-taste-frontend', 'impeccable', 'hallmark',
  'clone-site', 'dom-clone', 'remix-site', 'shader-extract',
  'oil-motion', 'animate', 'blender-to-web', 'blueprint', 'awwwards', 'jury',
  'playwright'
)
foreach ($skill in $skills) {
  $source = Join-Path $sourceRoot $skill
  if (-not (Test-Path -LiteralPath (Join-Path $source 'SKILL.md') -PathType Leaf)) {
    throw "Kaynak beceri eksik: $skill"
  }
}
New-Item -ItemType Directory -Path $targetRoot -Force | Out-Null
foreach ($skill in $skills) {
  $source = Join-Path $sourceRoot $skill
  $target = Join-Path $targetRoot $skill
  if (Test-Path -LiteralPath $target) {
    Write-Output "Mevcut klasör korundu: $target"
    continue
  }
  Copy-Item -LiteralPath $source -Destination $target -Recurse -ErrorAction Stop
}
```

4. Hedef ajanda yeni oturum açıp `node-testing` veya `impeccable` becerisini gördüğünü doğrula. Playwright, FFmpeg, Blender veya eklenti hesabı isteyen becerilerde ilgili aracın kullanılabilirliğini o iş sırasında ayrıca kontrol et. Beceri klasörlerinin taşınması hesap bağlantılarını kurmaz.
5. Devirde güncel proje dosyalarını, `.env.example` ve kurulum belgelerini kullan. Yerel `.env`, veritabanı parolaları, JWT anahtarı ve Postman tokenları kullanıcı ortamında kalır.

## Görev raporları

Alt ajanlar kullandıkları becerileri, değiştirdikleri dosyaları, test sonuçlarını ve kalan işleri ana ajana bildirir. Yeni bir beceri kullanıldığında ana ajan kaynak, commit veya sürüm ve indirme yolunu bu kataloğa ekler. Görev sırasında tamamlanan işler ve raporlardan çıkan kararlar `PROJECT_HANDOFF.md` içinde tutulur. Kullanıcıya önemli sonuçlar çalışma sırasında paylaşılır ve teslimde birleştirilir.
