# Design Document: オフライン個人用アカウント＆クレカ・銀行・パスキー管理ツール (Offline Account Manager)

## 1. Intent and Why (背景と目的)
ユーザーは多数のメールアドレス、ウェブアカウント、パスワード、2段階認証、パスキー、クレジットカード、銀行口座などを保有しており、それらの管理が急速に煩雑化している。特に近年普及が進むパスキーについて、「どのサイトをパスキーにしたのか」「どの端末（Apple/Google/ローカル）に鍵があるのか」「他端末（Windowsなど）からどう入るのか」が把握しづらくなっている。
また、外部のクラウドサービスやプロプライエタリなパスワードマネージャーに依存せず、完全なオフライン環境でデータを安全に暗号化して保管し、iPhoneやMac、将来の他環境でも安全かつポータブルに利用できるシンプルな個人用司令塔ツールを必要としている。

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals (達成すること)
- **完全オフライン動作**: 外部サーバーへの通信が一切発生せず、機密データがネットワーク上に送信されない。
- **強力なクライアントサイド暗号化**: ユーザーが指定した「マスターパスワード」のみを用いて、AES-256-GCM + PBKDF2（またはArgon2）で暗号化・復号する。
- **ポータブルな暗号化ファイル形式**: 単一の暗号化ファイル（`.enc` または `.json`）をエクスポート／インポート可能。AirDropによる手動共有、またはiCloud Drive等のローカル共有フォルダ経由での利用の双方に対応。
- **直感的なアカウント＆パスキー管理**:
  - アカウントごとに使用しているメールアドレス、ユーザーID、パスワード、セキュリティの質問・合言葉を記録。
  - パスキー登録状況（保管先端末・サービスごとのログイン方法・他端末からの入り方メモ）を明確に可視化。
  - 2段階認証（TOTP）のワンタイムコード自動生成（RFC 6238準拠）。
- **資産・決済情報の紐付け**:
  - クレジットカード情報の安全な保管、および「どのカードがどのサービスに登録されているか」の相互リンク・逆引き。
  - 銀行口座情報（支店・口座番号・名義、ネットバンキングID、合言葉、暗証番号、口座振替先）の保管。
- **レスポンシブなUI**: iPhone（Safariでのホーム画面追加・PWA）およびMac（ブラウザ表示）で快適に操作できるモダンなUI。

### Non-Goals (今回の対象外とすること)
- **OSネイティブの資格情報プロバイダ拡張 (Credential Provider Extension)**: iOSやmacOSのシステムレベルのパスワード自動入力ポップアップや、WebAuthn認証APIへの直接フックは対象外とする（ユーザーはアプリを開き、ワンタップでコピーして利用する）。
- **リアルタイムなクラウド自動同期サーバー**: 独自のバックエンドサーバーやデータベースは構築しない（ファイルの保存・共有はOSローカルやAirDrop/iCloud Driveなどのファイルシステムに委ねる）。

### Anti-Goals (絶対に避けること)
- **テレメトリや外部CDNへの依存**: Google Analyticsや外部フォント/スクリプトなどの外部リソース読み込みを一切行わない。
- **平文での自動保存・キャッシュ**: マスターパスワードや復号後の平文データをブラウザのLocalStorage等に無暗号で永続化しない。

---

## 3. Constraints (制約事項)
- **利用環境**: 主にiPhone（iOS Safari / PWA）およびMac（Safari / Chrome）。将来的にはWindowsやAndroidでも動作すること。
- **セキュリティ標準**: 暗号化にはブラウザ標準の `window.crypto.subtle` (Web Crypto API) を採用し、外部ライブラリなしで安全な暗号化（AES-GCM 256bit, PBKDF2 with SHA-256, 100,000+ iterations, ランダムSalt & IV）を実施する。
- **オフライン動作**: Service Workerまたは単一HTMLバンドル（SingleFile）により、インターネット切断時でも100%起動・動作すること。

---

## 4. Approaches Considered (検討したアプローチ)

### Approach 1: オフラインPWA / ローカルWebアプリ（選定・推奨）
- **概要**: React + TypeScript + Vite + Tailwind CSSで構築。Web Crypto APIを用いてブラウザ完結で暗号化・復号を行う。Service Workerでオフラインキャッシュ化。
- **メリット**:
  - iPhoneでもMacでも、Windows/Androidでも追加の開発なしで100%同一動作。
  - Xcodeの環境構築やApple Developer Programの有料登録、7日ごとの無料署名切れトラブルが一切ない。
  - 暗号化ファイルのダウンロード・アップロードが標準的なファイル操作で完結。
- **デメリット**: OSの自動入力機能（キーボード上のパスワード補完）と直接連携できない（クリップボードコピー運用）。
- **選定理由**: ユーザーの要望である「個人用」「iPhoneとMac特化だが他環境でも使える」「オフライン」「暗号化ファイルでの共有」に最も合致し、運用の手間が最も少ないため。

### Approach 2: SwiftUI ネイティブアプリ（iOS / macOS）
- **概要**: Swift/SwiftUIとApple CryptoKitで構築。
- **メリット**: Face ID/Touch IDによる生体認証ロック解除が可能。
- **デメリット**: 個人用でiPhoneにインストールし続けるにはXcodeでの有線接続ビルドやDeveloperアカウント更新が必要であり、将来他OS（Windows等）で使えない。
- **不採用理由**: 配布・維持のハードルが高く、将来のマルチプラットフォーム性に欠けるため。

### Approach 3: CLI / デスクトップ専用ツール (Electron / Rust)
- **概要**: PC向けアプリ。
- **デメリット**: iPhoneでの利用が極めて困難。
- **不採用理由**: iPhoneでの利用が必須要件であるため。

---

## 5. Detailed Architecture & Design (詳細設計)

### 5.1 データモデル (Data Schema)

復号されたJSONデータは以下の構造を持つ：

```typescript
interface VaultData {
  version: number;
  lastUpdated: string; // ISO 8601
  emails: string[]; // 保有メールアドレスのプール
  accounts: AccountEntry[];
  creditCards: CreditCardEntry[];
  bankAccounts: BankAccountEntry[];
  secureNotes: SecureNoteEntry[];
}

interface AccountEntry {
  id: string;
  serviceName: string; // 例: Amazon.co.jp
  category: string; // ショッピング, SNS, 金融, 開発, その他
  url?: string;
  email: string; // 登録メールアドレス
  username?: string; // ユーザーID
  password?: string;
  
  // 認証方式・パスキー管理
  authType: 'password' | 'passkey' | 'totp_only' | 'other';
  passkeyDetails?: {
    enabled: boolean;
    storageLocation: 'apple' | 'google' | 'device_local' | 'security_key' | 'other';
    locationNote?: string; // 例: "iPhoneのFace IDで登録"
    otherDeviceLoginNote?: string; // 例: "WindowsからはiPhoneカメラでQRコードを読み取る"
  };
  
  // 2段階認証 (TOTP)
  totpSecret?: string; // Base32シークレット (自動計算・カウントダウン表示用)
  backupCodes?: string; // リカバリーコード
  
  // セキュリティの質問・合言葉
  securityQuestions?: Array<{
    question: string;
    answer: string;
  }>;
  
  // 決済・引き落としの紐付け
  linkedCreditCardId?: string; // CreditCardEntry.id
  linkedBankAccountId?: string; // BankAccountEntry.id
  subscriptionNote?: string; // 月額課金等のメモ
  
  notes?: string;
  updatedAt: string;
}

interface CreditCardEntry {
  id: string;
  label: string; // 例: 三井住友ゴールド(NL)
  cardholder: string;
  cardNumber: string; // 16桁等
  expireMonth: string; // MM
  expireYear: string; // YY
  cvv: string;
  pin?: string; // 暗証番号
  notes?: string;
  updatedAt: string;
}

interface BankAccountEntry {
  id: string;
  bankName: string; // 例: 三井住友銀行
  branchName: string; // 例: 渋谷支店
  branchCode?: string; // 例: 123
  accountType: 'ordinary' | 'current' | 'savings'; // 普通, 当座, 貯蓄
  accountNumber: string;
  accountHolder: string;
  
  // インターネットバンキング情報
  onlineBanking?: {
    loginId?: string; // 契約者番号 / 店番口座番号
    loginPassword?: string;
    securityQuestions?: Array<{ question: string; answer: string }>;
    cardPin?: string; // キャッシュカード暗証番号
    notes?: string;
  };
  
  updatedAt: string;
}

interface SecureNoteEntry {
  id: string;
  title: string;
  content: string;
  updatedAt: string;
}
```

### 5.2 暗号化エンベロープ形式 (Encrypted File Format)

保存・エクスポートされるファイル（`vault.enc`）は以下のJSON形式：

```json
{
  "format": "offline-account-manager-vault",
  "version": 1,
  "kdf": {
    "algorithm": "PBKDF2",
    "hash": "SHA-256",
    "iterations": 200000,
    "salt": "<Base64 encoded 16 bytes salt>"
  },
  "encryption": {
    "algorithm": "AES-GCM",
    "iv": "<Base64 encoded 12 bytes IV>",
    "tagLength": 128
  },
  "ciphertext": "<Base64 encoded encrypted VaultData JSON string>"
}
```

### 5.3 セキュリティ・ライフサイクル及びストレージ設計

1. **暗号化データのローカル永続化 (IndexedDB) [Builder's Call: ユーザビリティ確保]**:
   - 平文データやマスターパスワードは**絶対に永続化しない**（メモリ内のみ保持）。
   - 一方で、**暗号化された暗号文（Ciphertext Envelope）のみ**をブラウザの `IndexedDB` に安全にキャッシュ保存する。
   - これにより、iPhoneでPWAアイコンをタップして起動した際、毎回ファイル選択ダイアログを開く必要がなく、マスターパスワードを入力するだけですぐにアンロック可能にする。
   - 変更（アカウント追加・編集）時は即座に再暗号化してIndexedDBにコミット（データ消失防止）。
   - 他端末への受け渡しやバックアップのために、「暗号化ファイル（`.enc`）のエクスポート」ボタンを常に提供する。

2. **マルチデバイス同期セマンティクス [Builder's Call: シンプルさと安全性の両立]**:
   - 別端末からエクスポートされた `vault.enc` をインポートする際は、**アトミックな置き換え（最新ファイルでの上書き）** を基本とする。
   - インポート前に「現在の金庫の最終更新日時」と「インポートするファイルの更新日時・件数」を比較する確認モーダルを表示。
   - 誤操作による上書き事故を防ぐため、インポート直前に「インポート直前バックアップ（直前の暗号化データ）」をローカルに自動退避する。

3. **バックグラウンド・自動ロック制御 [Builder's Call: モバイルUXの最適化]**:
   - iPhoneでの利用時、他アプリ（ブラウザや認証コード確認）に切り替えた瞬間（`visibilitychange: hidden`）に即時ロックされると、URLやパスワードのコピー＆ペースト作業が著しく阻害される。
   - そのため、**バックグラウンド移行時は1〜2分間のグレースピリオド（猶予期間）** を設ける。1〜2分以内にアプリに戻ればロック解除状態を維持する。
   - 画面上にはいつでも即座にロックできる「今すぐロック」ボタンを目立つ位置に配置。
   - 放置時の無操作ロックタイマーはデフォルト5分（設定で変更可能）。

4. **初期化 / 初回起動**:
   - ユーザーがマスターパスワードを設定。
   - 暗号的に安全な乱数でSaltを生成し、PBKDF2（200,000回）でAES-256鍵を導出。
   - 空のVaultDataを暗号化してIndexedDBに保存、および初回バックアップ用ファイルを生成。

5. **保存・エクスポート**:
   - 「暗号化して保存／エクスポート」ボタンで最新の暗号化ファイル（`vault.enc`）を生成・ダウンロード。
   - MacではFile System Access APIが利用可能な場合はローカルファイルへの直接上書き保存も選択可能。

### 5.4 UI/UX デザイン
- **画面構成**:
  - **サイドバー / タブ**:
    - 🔍 全体検索 (アカウント名、メール、タグ、パスキー有無、カード名などをインクリメンタル検索)
    - 🔑 アカウント一覧
    - 💳 クレジットカード一覧（逆引き：どのサービスに登録されているかバッジ表示）
    - 🏦 銀行口座一覧（逆引き：どの口座から引き落としがあるか）
    - ✉️ 保有メールアドレス一覧（メールアドレスごとの利用サービス一覧）
    - ⚙️ 設定 / 金庫のエクスポート・インポート
  - **TOTP表示**:
    - 30秒カウントダウンのアニメーションサークルと、ワンタップでクリップボードにコピーできる6桁数字。
  - **パスキー状況バッジ**:
    - 各アカウントのカード上に `[パスキー: Apple]` や `[パスキー: 未設定]` 等のステータスバッジを常時表示。
  - **マスク表示 & コピー機能**:
    - パスワード、クレカ番号、CVV、暗証番号はデフォルトで `••••••••` 表示。目のアイコンで表示切り替え、コピーボタンでクリップボードへ。

---

### 5.4 アプリケーション配信およびホスティングモデル (Delivery & Hosting)
- **配信方式**: GitHub Pages等の安全な静的ホスティング（HTTPS）を利用。
- **セキュリティ原則**:
  - 静的ホストには静的アセット（HTML, JS, CSS, アイコン, Service Workerスクリプト）のみを配置。
  - バックエンドAPIやログ収集・テレメトリは一切持たない（完全ゼロ・バックエンド）。
  - クライアント側でService Worker（CacheFirst戦略）により、初回アクセス時に全アセットを端末ローカルに永続キャッシュ。
  - 以降は機内モードや完全オフラインでもホーム画面アイコンから100%起動可能。
  - アカウント、パスワード、クレジットカード、銀行口座等の個人データは**1バイトたりとも外部ネットワークに送信されない**（端末内IndexedDBおよびユーザー操作による暗号化ファイル出力のみ）。

---

## 7. What's Left to the Builder (実装者に委ねられる事項)
- UIライブラリ（Lucide Icons, Tailwind CSS等）の選定とコンポーネント分割。
- クリップボード自動消去タイマー（セキュリティ向上用）の実装。
- パスワード自動生成器（桁数、英大文字・小文字・記号・数字の選択）の実装。
- オフライン動作を保証するビルド設定（Vite PWAプラグイン設定または単一HTML出力）。
