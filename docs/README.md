# Apex — Dokümantasyon Dizini

> **Pusula:** [`docs/vision/apex-vision.md`](vision/apex-vision.md)
> Apex, Formula 1 verisi üzerine kurulmuş, bağımsız ve ticari olmayan bir sistem tasarımı ve veri orkestrasyonu vitrinidir.

---

## 1. Otorite sırası

1. **Kod ve testler:** gerçek kod tabanı ve yeşil testler.
2. **Referans ([`reference/apex-reference.md`](reference/apex-reference.md)):** ölçülmüş, doğrulanmış durum ve sistem envanteri; her bölümde `Last verified` tarihi.
3. **Tasarım ([`design/apex-design.md`](design/apex-design.md)) ve bileşen spesifikasyonları ([`design/apex-component-rules.md`](design/apex-component-rules.md)):** arayüz ve bileşen standartları.
4. **Vizyon ([`vision/apex-vision.md`](vision/apex-vision.md)):** projenin amacı ve sınırları.

Bir belge kodla çelişirse belge düzeltilir ya da silinir.

---

## 2. Harita

```
docs/
├── README.md                              # Bu dosya
├── PRODUCT.md                             # Proje ve ürün özeti
├── index.html                             # GitHub Pages mühendislik notları giriş sayfası
├── site/                                  # Mühendislik notları statik betik, stil ve veri dosyaları
├── vision/
│   ├── apex-vision.md                     # Vizyon ve kapsam
│   └── technical.md                       # Kısa teknik özet
├── design/
│   ├── apex-component-rules.md            # Bileşen tasarım spesifikasyonları
│   ├── apex-design.md                     # Tasarım sistemi (token'lar, tipografi, yüzeyler)
│   └── tokens.json                        # app/globals.css token'larının aynası
└── reference/
    ├── apex-reference.md                  # Yaşayan sistem referansı ve ölçüm tabanı
    ├── mimari.md                          # Backend mimarisi, modüller ve veri akışı
    ├── media-sistemi.md                   # Medya sistemi: kaynak, lisans kapısı, API
    ├── muhendislik-dersleri.md            # Yaşanmış mühendislik dersleri ve çözümleri
    ├── guvenlik-durum-tespiti.md          # Güvenlik durum tespiti
    ├── hikaye-gorselleri-kaynak-listesi.md # Antoloji görsel kaynak takibi (script ile üretilir)
    └── anthology-image-map.md             # Antoloji hikâye–görsel eşlemesi
```

---

## 3. Kurallar

- **Kök dizin:** yalnızca [`README.md`](../README.md), [`README.tr.md`](../README.tr.md) ve [`LICENSE`](../LICENSE) belge olarak kökte durur; diğer belgeler `docs/` altındadır.
- **Yaşam döngüsü:** geçerliliğini yitiren raporlar temizlenir; tarihsel kayıt git geçmişidir.
- **Tazelik:** bir değişiklik bir belgeyi yanlış hâle getiriyorsa belge aynı commit'te güncellenir.
- **Bağlantılar:** iç bağlantılar göreli yazılır ve kırık bağlantı bırakılmaz.
