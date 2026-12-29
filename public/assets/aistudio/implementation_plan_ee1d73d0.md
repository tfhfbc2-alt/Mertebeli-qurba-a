# Üçmərtəbəli Qurbağalar: Modulyar Memarlıq və Ada İnkişaf Planı

Mövcud tək-fayl HTML versiyasındakı bütün oyun mexanikalarını, vahid ada xəritəsini, 4 fəsli, düşmənləri, səsləri və Azərbaycan dilində interfeysi sıfır itki ilə müstəqil, tək-məsuliyyətli modullara ayırırıq. Bu addım hər sonrakı düzəlişin (xüsusilə ada xəritəsi, yollar və vizual cilalanma tapşırıqlarının) yalnız lazım olan bölməyə nöqtə-atışı müdaxilə ilə sürətli aparılmasına imkan verəcək.

## İstifadəçi Təsdiqi və Əsas Qərarlar

> [!IMPORTANT]
> Birinci mərhələdə verdiyin cavablar aşağıdakı kimi planlaşdırmaya daxil edildi. Planı təsdiqlədikdən sonra dərhal 1:1 modulyar quruluşa keçəcək, işlək şəkildə yoxlayacaq və ardından Ada xəritəsi/vizual cilalanma mərhələsinə hazır olacağıq.

- **Təsdiqlənmiş Qərar 1 — Mərhələli Yanaşma**: Əvvəlcə bütün oyun heç bir funksiya itirilmədən təmiz modullara bölünəcək və eyni səviyyədə işlək hala gətiriləcək; yeni tapşırıqlara (ada xəritəsi və vizual cilalanma) dərhal bunun ardınca keçiləcək.
- **Təsdiqlənmiş Qərar 2 — Növbəti İnkişaf İstiqaməti**: Modulyar baza təsdiqləndikdən sonra ilk yeni tapşırıq paketi **Ada xəritəsi, yollar/işarələr və vizual cilalanma** üzrə olacaq.
- **Təsdiqlənmiş Qərar 3 — Tək-Fayl HTML Yükləmə Düyməsi**: Başlıq və fasilə menyusundakı tək-fayl HTML yükləmə düyməsi qorunacaq və mövcud son HTML versiyasını problemsiz yükləyəcək.

---

## 1. Ümumi Baxış və Əsas Konsept

- **Nə Edir**: Oyunçunu üç üst-üstə dayanmış qurbağa (altda mamırlı qurbağa, ortada fənərli qurbağa, üstdə palıd papaqlı və yarpaq paraşütlü qurbağa) ilə bütöv bir dağ adasında səyahətə çıxaran 3D macəra-platformeridir. Mərkəzdəki Qədim Ağacdan başlayaraq 3 fərqli bölgədə (Meşə Cığırı, Sallanma Kanyonu, Göbələk Mağarası) qədim fənərləri yandırıb Vulkan Zirvəsinin möhrünü açmaq və Daş-Köz Ruhunu məğlub edərək son mayakı alovlandırmaq əsas məqsəddir.
- **Hədəf İstifadəçi**: Həm kompüterdə (klaviatura + siçan), həm də mobil toxunma ekranlarında (virtual joystik və aksiyon düymələri) rahat oynayan macəra-platformer oyunçuları və davamlı olaraq səviyyə/vizual təkmilləşdirmə aparan oyun müəllifi.
- **Əsas Dəyər**: Monolit sıxılmış kodun bir-birindən təcrid olunmuş, oxunaqlı bloklara bölünməsi sayəsində gələcəkdə məsələn yalnız 2-ci fəslin körpüsünü, yalnız ada cığırlarını və ya yalnız kamera/fizika parametrlərini dəyişmək saniyələr çəkəcək və digər sistemləri pozmayacaq.

---

## 2. İstifadəçi Təcrübəsi və Vizual Dizayn

### Əsas İstifadəçi Axınları
1. **Başlanğıc Ekranı**: Canlı 3D ada fonu üzərində oyunun adı ("Üçmərtəbəli Qurbağalar · Meşənin Son Qığılcımı"), əsas başlatma düyməsi ("Səyahətə Başla"), qısa idarəetmə bələdçisi, ən yaxşı böcək rekordu və tək-fayl HTML yükləmə düyməsi.
2. **Aktiv Oyun və Kəşfiyyat**: Tam ekran maneəsiz 3D görüntü (mərkəzi baxış sahəsi 100% açıq). Yuxarı sol hissədə ürəklər (can), cari zona adı və fənər/böcək sayğacları; yuxarı mərkəzdə hədəfə yönləndirən canlı kompas zolağı; aşağı hissədə kontekstual ipucları, dil kilidlənməsi bildirişi və yığcam idarəetmə göstəricisi (mobildə sol joystik + sağda tullanma/sıxılma/dil düymələri).
3. **Mərkəz və 4 Fəsil Axını**:
   - *Mərkəz (Qədim Ağac)*: Müdrik Tısbağa oyunçunun cari irəliləyişinə uyğun dinamik Azərbaycan dilində yol göstərir; abidədə yanan mini-fənərlər irəliləyişi vizual əks etdirir.
   - *1-ci Fəsil (Meşə Cığırı)*: Sıxılma tuneli, sıçrayan göbələklər, dil ilə çəkilən tərəzi tapmacası, 1-ci fənər və qısa yol körpüsü.
   - *2-ci Fəsil (Sallanma Kanyonu)*: Şəlalə hövzəsi, budaq halqaları ilə sallanma, fırlanan su dəyirmanı, şişən böcəklə çürük dirəyi yıxıb körpünü endirmə və 2-ci fənər.
   - *3-cü Fəsil (Göbələk Mağarası)*: İşıq yayıcı, 3 fırlanan kristal sütun, şüanı kəsən Kristal Xərçəngin çevrilməsi, enən daş qapı və 3-cü fənər.
   - *4-cü Fəsil (Vulkan Zirvəsi)*: 3 fənər yandıqdan sonra açılan vulkan möhrü, 14 saniyəlik soyuyan lava daşları, Daş-Köz Ruhu bossu (köz qayalarını soyuq hovuza yönləndirərək buxar qaldırıcısı yaratmaq) və son mayak.
4. **Fasilə, Məğlubiyyət və Qələbə Ekranları**: Yoxlama nöqtəsindən davam, sərbəst gəzinti ("Azad Gəzinti") rejimi, yenidən başlama və yükləmə imkanları.

### Vizual Kimlik və Tema
- **Estetik İstiqamət**: İsti, nağılvari təbii meşə-ada atmosferi — günəşli sahil və mamırlı cığırlardan qaranlıq biolüminessent mağaraya və qızmar vulkan zirvəsinə doğru dinamik keçid edən əl işi görünüşlü 3D dünya.
- **Rəng Palitrası və Atmosfer**:
  - `--background`: Dərin meşə gecəsi / tünd obsidian (`#0D1512` – `#141E1A`) — HUD panelləri və menyular üçün yüksək kontrastlı yarımşəffaf tünd səthlər (WebGL üzərində performans düşüşü yaratmaması üçün `backdrop-filter` olmadan).
  - `--primary`: Qızılı fənər kəhrəbası (`#F5B041` / `#F59E0B`) — fənərlər, əsas düymələr, kompas hədəfi və böcək parıltısı.
  - `--accent`: Təbii mamır yaşılı (`#4ADE80` / `#2E8B57`) — qurbağa təbiəti, sağlamlıq/təhlükəsiz yollar və vulkan üçün köz narıncısı (`#EF4444` / `#F97316`).
  - Zonalara uyğun dinamik duman (`FogExp2`), isti günəş istiqamətli işığı (`DirectionalLight`), sərin səma-torpaq əks işığı (`HemisphereLight`) və PBR əksləri üçün `RoomEnvironment` mühit xəritəsi.
- **Tipoqrafiya və İyerarxiya**:
  - Başlıqlar və zona adları üçün xarakterik serif `Fraunces` (balanslı sətir bölgüsü ilə).
  - Oxunaqlı UI, dialoqlar və ipucları üçün `Plus Jakarta Sans`.
  - Sayğaclar, lava taymeri və kompas məsafələri üçün `JetBrains Mono` (`tabular-nums` ilə titrəməyən rəqəm düzümü).
- **Komponent Tərzi və Təmizlik**: Heç bir süni status nöqtəsi, nəbz kimi yanıb-sönən bəzək, artıq kapsul ("pill") yığını və ya mərkəzi görüntünü bağlayan yan panel yoxdur. Bütün mətnlər yüksək oxunaqlılıq (WCAG AA) və mobil toxunma hədəfləri ($\ge 44\text{px}$) ilə qurulur.

### İnteraktiv Rəy və Hərəkət
- Qurbağa sütununda yay-sönümlənməli (spring-damped) yırğalanma, tullanmada coyote-time və jump-buffer rahatlığı, sıxılmada hamar hündürlük keçidi, dil kilidlənməsində vizual hədəf halqası, zərbədə ekran titrəməsi (trauma shake) və dinamik FOV dəyişimi qorunur.
- WebGL kontekst itkisi (`webglcontextlost` / `webglcontextrestored`) hadisələri etibarlı idarə olunur.

---

## 3. Əsas Məhsul Qərarları və Tarazlıqlar

- **Qərar 1 — Əvvəl 1:1 Modulyar Ayrılma, Sonra Ada Cilalanması**
  - *Seçilmiş Yanaşma*: İlk icra dövründə bütün mövcud məntiq, koordinatlar, relyef düsturları, tapmacalar və vizual detallar 100% qorunaraq müstəqil modullara ayrılır. Yalnız təmiz işlədiyi təsdiqləndikdən sonra növbəti addımda Ada xəritəsi, yollar və vizual cilalanma dəyişikliklərinə başlanılır.
  - *Niyə*: Eyni anda həm kodu bölmək, həm də xəritəni dəyişmək baş verə biləcək fizika və ya toqquşma xətalarının mənbəyini tapmağı çətinləşdirir. Təmiz baza üzərindən dəyişiklik etmək həm təhlükəsiz, həm də çox sürətlidir.
  - *Nəzərdən Keçirilən Alternativ*: Bütün yenilikləri modulyarlaşdırma ilə eyni anda etmək — səhv riskini artırdığı üçün kənara qoyuldu.

- **Qərar 2 — Məlumat Saxlama və HTML Yükləmə**
  - *Seçilmiş Yanaşma*: Tək-oyunçulu macəra oyunu üçün ən yaxşı işıqlı böcək rekordu brauzerin `localStorage` yaddaşında saxlanılır (gələcəkdə yoxlama nöqtəsi yaddaşı əlavə etmək də bu qatda asan olacaq). Tək-fayl HTML yükləmə düyməsi isə mövcud statik HTML aktivini birbaşa yükləməyə bağlanır.
  - *Niyə*: Hesab yaratmağa ehtiyac olmadan ani yüklənmə və sıfır server gecikməsi təmin edir.

- **Qərar 3 — Prosedural 3D Resurslar və Proqram WebGL Qoruması**
  - *Seçilmiş Yanaşma*: Bütün teksturalar (Canvas 2D), materiallar, 3D qurbağa/düşmən/mühit modelləri və Web Audio səs effektləri 100% prosedural qalır (`RoomEnvironment` PBR əksləri + instanced ağac/qaya/köpük qrupları). Proqram əsaslı WebGL mühitləri aşkar edildikdə yalnız render xərci (kölgə, piksel nisbəti, kadr tənzimləməsi) yüngülləşdirilir, səhnə məzmunu dəyişmir.
  - *Niyə*: Xarici 404 fayl riski sıfırlanır və istənilən cihazda stabil kadr sürəti qorunur.

---

## 4. Texniki Memarlıq və Məlumat Strategiyası *(Texniki İstinad)*

### Modulyar Sistem və Komponent Diaqramı

Aşağıdakı quruluş oyunun hər bir hissəsini ayrı məsuliyyət sərhədində saxlayır ki, gələcək dəyişikliklər yalnız bir bloka toxunsun:

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                         Tətbiq Qabığı (React UI)                        │
│  ┌─────────────────────┐   ┌────────────────────┐   ┌────────────────┐  │
│  │ Başlıq / Fasilə /   │   │  Aktiv Oyun HUD    │   │ Mobil Toxunma  │  │
│  │ Qələbə / Məğlubiyyət│   │ (Can, Kompas, Zona,│   │  Joystik və    │  │
│  │    Modalları        │   │  İpucu, Taymer)    │   │  Düymələr      │  │
│  └──────────┬──────────┘   └─────────┬──────────┘   └───────┬────────┘  │
└─────────────┼────────────────────────┼──────────────────────┼───────────┘
              │      Vəziyyət Axını    │    İdarəetmə Girişi  │
              ▼                        ▼                      ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                   Mərkəzi 3D Oyun Mühərriki (Engine)                    │
│  • Renderer, Kamera (Orbit/FOV/Shake), İşıq + Dinamik Zona Atmosferi    │
│  • Əsas Oyun Döngüsü (Clock, Fizika, Toqquşma, Yoxlama Nöqtələri)       │
│  • Input İdarəetməsi (Klaviatura, Pointer Lock, Siçan, Mobil)           │
└───────┬───────────────┬──────────────┬──────────────┬───────────┬───────┘
        │               │              │              │           │
        ▼               ▼              ▼              ▼           ▼
┌──────────────┐ ┌────────────┐ ┌────────────┐ ┌───────────┐ ┌───────────┐
│ Vahid Ada &  │ │ Üçmərtəbəli│ │  Düşmən    │ │ Prosedural│ │ Material &│
│ Relyef Bloku │ │ Qurbağalar │ │  Sistemi   │ │   Səs     │ │ Tekstura  │
│ • Hündürlük  │ │ • 3D Model │ │ • 7 növ    │ │ (WebAudio │ │ Kitabxana │
│   xəritəsi   │ │ • Yay/Sıxıl│ │ • Patrull  │ │  külək +  │ │ • Canvas  │
│ • Cığırlar   │ │ • Paraşüt  │ │ • Boss AI  │ │  11 SFX)  │ │   PBR     │
│ • Okean/Dağ  │ │ • Dil/Hədəf│ │ • Zərbə    │ └───────────┘ └───────────┘
│ • Ağac/Qaya  │ └────────────┘ └────────────┘
└──────┬───────┘
       │  Ortaq Obyektlər (Fənər, Böcək, Yoxlama Nöqtəsi, Platforma)
       ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                  Müstəqil Zona və Fəsil Modulları                       │
│  ┌───────────┐ ┌───────────┐ ┌───────────┐ ┌───────────┐ ┌───────────┐  │
│  │  Mərkəz   │ │ 1-ci Fəsil│ │ 2-ci Fəsil│ │ 3-cü Fəsil│ │ 4-cü Fəsil│  │
│  │ Qədim Ağac│ │   Meşə    │ │ Sallanma  │ │  Göbələk  │ │  Vulkan   │  │
│  │ & Tısbağa │ │  Cığırı   │ │  Kanyonu  │ │ Mağarası  │ │  Zirvəsi  │  │
│  └───────────┘ └───────────┘ └───────────┘ └───────────┘ └───────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
```

### Məlumat Modeli və Vəziyyət
- **Dünya Vəziyyəti (`WorldState`)**: Yanan fənərlər (`lanterns[0..2]`), toplanmış 15 işıqlı böcək, aktiv yoxlama nöqtəsi, açılmış qısa yollar (1-ci fəsil kötük körpüsü, 2-ci fəsil sarmaşıq, 3-cü fəsil mağara qapısı, 4-cü fəsil vulkan möhrü), lava soyutma taymeri (14s), buxar qaldırıcı taymeri (14s) və qələbə / azad gəzinti bayrağı.
- **Oyunçu Vəziyyəti (`PlayerState`)**: Mövqe, sürət, yerə təmas, coyote/buffer taymerləri, sıxılma (hündürlük 2.55 → 1.15), yarpaqla süzmə, dil tutma/sallanma/itələmə hədəfi, can (3 ürək) və toxunulmazlıq müddəti.
- **HUD Anlıq Görüntüsü (`HudSnapshot`)**: Yalnız dəyişdikdə React interfeysinə ötürülən yüngül obyekt (can, cari zona, fənər və böcək sayları, ən yaxşı rekord, kompas bucağı və hədəf istiqaməti, aktiv ipucu, kilidlənmiş hədəf etiketi, lava taymeri, modal ekran növü). Bu yanaşma React yeniləmələrinin 3D kadr sürətini ləngitməsinin qarşısını alır.

### İnteraktiv Komponent və Vəziyyət Xəritəsi
- **Başlıq / Fasilə / Son Ekran Modalları**: "Səyahətə Başla", "Davam Et", "Yoxlama Nöqtəsinə Qayıt", "Yenidən Başla", "Azad Gəzinti", səs aç/bağla və "HTML Yüklə" düymələrinin hər biri birbaşa Mərkəzi Mühərrikin uyğun idarəetmə metodunu çağırır və pointer-lock/audio vəziyyətini sinxronlaşdırır.
- **Kompas və Zona Göstəricisi**: Oyunçunun baxış istiqamətinə və növbəti aktiv tapşırığa (yanmamış fənər və ya son mayak) əsasən real vaxtda hədəf nişanını və məsafəni yeniləyir.
- **Tək-Nöqtəli Tapmaca Qarşılıqlı Əlaqələri**: Dil kilidlənməsi avtomatik olaraq yaxındakı keçidləri (kötük tərəzisi, kanyon budaq halqaları, su dəyirmanı qarmaqları, şişən böcək, kristal sütunlar, kristal xərçəng, lava düymələri, köz qayaları, vulkan tıpası) tanıyır və kontekstual etiket göstərir.

### Növbəti Mərhələ Hazırlığı (Ada Xəritəsi, Yollar və Vizual Cilalanma)
Modulyar ayırma tamamlanıb yoxlandıqdan sonra növbəti tapşırığımız birbaşa **Vahid Ada & Relyef Bloku** və müvafiq **Zona Modulları** üzərində nöqtə-atışı aparılacaq:
- Zonalararası cığırların daha aydın oxunması, taxta yol işarələri və vizual istiqamət bələdçiləri.
- Relyef-obyekt oturuşunun (ağaclar, qayalar, körpülər, mağara girişi) tam yerə yapışması və sahil/şəlalə/vulkan vizual detallarının gücləndirilməsi.
- İstədiyin spesifik ada dəyişikliklərinin ayrıca modullarda sürətlə tətbiqi.
