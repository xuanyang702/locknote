package credentials

import (
	"bytes"
	"path/filepath"
	"testing"

	"locknote/internal/crypto"
	"locknote/internal/database"
)

func newTestService(t *testing.T) (*Service, *database.DB) {
	t.Helper()
	tempDir := t.TempDir()
	db, err := database.New(filepath.Join(tempDir, "locknote-test.db"))
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	service := NewService(db)
	service.SetMasterKey(crypto.NewService().DeriveDataKey("CRED-TEST-KEY"))
	return service, db
}

func TestCredentialServiceCRUDAndEncryption(t *testing.T) {
	service, db := newTestService(t)

	created, err := service.Create(CreateCredentialInput{
		Type:     TypeWeb,
		Name:     "GitHub",
		Account:  "alice@example.com",
		Password: "s3cret!",
		Link:     "https://github.com",
		Notes:    "personal",
	})
	if err != nil {
		t.Fatalf("create credential: %v", err)
	}
	if created.Type != TypeWeb || created.Name != "GitHub" || created.Account != "alice@example.com" || created.Password != "s3cret!" || created.Link != "https://github.com" || created.Notes != "personal" {
		t.Fatalf("unexpected created credential: %+v", created)
	}

	listed, err := service.List()
	if err != nil {
		t.Fatalf("list credentials: %v", err)
	}
	if len(listed) != 1 {
		t.Fatalf("expected 1 credential, got %d", len(listed))
	}

	updated, err := service.Update(UpdateCredentialInput{
		ID:       created.ID,
		Name:     "GitHub Work",
		Account:  "alice@work.com",
		Password: "new-pass",
		Link:     "https://github.com/work",
		Notes:    "work",
	})
	if err != nil {
		t.Fatalf("update credential: %v", err)
	}
	if updated.Type != TypeWeb || updated.Name != "GitHub Work" || updated.Account != "alice@work.com" || updated.Password != "new-pass" || updated.Link != "https://github.com/work" || updated.Notes != "work" {
		t.Fatalf("unexpected updated credential: %+v", updated)
	}

	metas, err := db.ListCredentials()
	if err != nil {
		t.Fatalf("list metas: %v", err)
	}
	if len(metas) != 1 {
		t.Fatalf("expected 1 meta, got %d", len(metas))
	}
	checks := []struct {
		label     string
		blob      []byte
		forbidden []byte
	}{
		{"name", metas[0].EncryptedName, []byte("GitHub Work")},
		{"account", metas[0].EncryptedAccount, []byte("alice@work.com")},
		{"password", metas[0].EncryptedPassword, []byte("new-pass")},
		{"notes", metas[0].EncryptedNotes, []byte("work")},
		{"link", metas[0].EncryptedLink, []byte("https://github.com/work")},
	}
	for _, check := range checks {
		if bytes.Contains(check.blob, check.forbidden) {
			t.Fatalf("%s ciphertext contains plaintext", check.label)
		}
	}

	if err := service.Delete(created.ID); err != nil {
		t.Fatalf("delete credential: %v", err)
	}
	listed, err = service.List()
	if err != nil {
		t.Fatalf("list after delete: %v", err)
	}
	if len(listed) != 0 {
		t.Fatalf("expected empty list after delete, got %d", len(listed))
	}
}

func TestCredentialServiceAPIPrimaryAndSubAccounts(t *testing.T) {
	service, _ := newTestService(t)

	primary, err := service.Create(CreateCredentialInput{
		Type:        TypeAPI,
		Name:        "Qwen",
		ModelName:   "qwen-max",
		Account:     "main@example.com",
		Role:        RolePrimary,
		Password:    "main-pass",
		Phone:       "13800000000",
		DocURL:      "https://docs.example.com",
		CurlExample: "curl https://api.example.com",
		Notes:       "primary note",
	})
	if err != nil {
		t.Fatalf("create primary: %v", err)
	}
	if primary.Role != RolePrimary || primary.ParentID != "" || primary.ModelName != "qwen-max" || primary.Phone != "13800000000" {
		t.Fatalf("unexpected primary: %+v", primary)
	}

	child, err := service.Create(CreateCredentialInput{
		Type:      TypeAPI,
		Name:      "Qwen Sub",
		ModelName: "qwen-plus",
		Account:   "sub@example.com",
		Role:      RoleSub,
		ParentID:  primary.ID,
		Password:  "sub-pass",
	})
	if err != nil {
		t.Fatalf("create child: %v", err)
	}
	if child.Role != RoleSub || child.ParentID != primary.ID {
		t.Fatalf("unexpected child: %+v", child)
	}

	standalone, err := service.Create(CreateCredentialInput{
		Type:    TypeAPI,
		Name:    "Standalone Sub",
		Account: "alone@example.com",
		Role:    RoleSub,
		Password: "alone-pass",
	})
	if err != nil {
		t.Fatalf("create standalone sub: %v", err)
	}
	if standalone.Role != RoleSub || standalone.ParentID != "" {
		t.Fatalf("unexpected standalone: %+v", standalone)
	}

	if err := service.Delete(primary.ID); err != nil {
		t.Fatalf("delete primary: %v", err)
	}
	listed, err := service.List()
	if err != nil {
		t.Fatalf("list after primary delete: %v", err)
	}
	if len(listed) != 1 || listed[0].ID != standalone.ID {
		t.Fatalf("expected only standalone after cascading delete, got %+v", listed)
	}
}

func TestCredentialServiceRequiresNameUnlockAndType(t *testing.T) {
	tempDir := t.TempDir()
	db, err := database.New(filepath.Join(tempDir, "locknote-test.db"))
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	defer db.Close()

	service := NewService(db)
	if _, err := service.Create(CreateCredentialInput{Type: TypeApp, Name: "x"}); err == nil {
		t.Fatalf("expected not unlocked error")
	}

	service.SetMasterKey(crypto.NewService().DeriveDataKey("CRED-TEST-KEY"))
	if _, err := service.Create(CreateCredentialInput{Type: TypeApp, Name: "   "}); err == nil {
		t.Fatalf("expected name required error")
	}
	if _, err := service.Create(CreateCredentialInput{Type: "nope", Name: "x"}); err == nil {
		t.Fatalf("expected unsupported type error")
	}
	if _, err := service.Create(CreateCredentialInput{Type: TypeLegacy, Name: "x"}); err == nil {
		t.Fatalf("expected legacy create rejection")
	}
}

func TestCredentialServiceAppAccount(t *testing.T) {
	service, _ := newTestService(t)
	created, err := service.Create(CreateCredentialInput{
		Type:     TypeApp,
		Name:     "WeChat",
		Account:  "wxid_1",
		Password: "pwd",
	})
	if err != nil {
		t.Fatalf("create app: %v", err)
	}
	if created.Type != TypeApp || created.Name != "WeChat" || created.Role != "" || created.ParentID != "" {
		t.Fatalf("unexpected app credential: %+v", created)
	}
}
