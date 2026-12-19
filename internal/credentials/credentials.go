package credentials

import (
	"errors"
	"locknote/internal/crypto"
	"locknote/internal/database"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

const (
	TypeAPI    = "api"
	TypeApp    = "app"
	TypeWeb    = "web"
	TypeLegacy = "legacy"

	RolePrimary = "primary"
	RoleSub     = "sub"
)

type Service struct {
	db        *database.DB
	crypto    *crypto.Service
	masterKey []byte
	mu        sync.RWMutex
}

type Credential struct {
	ID          string `json:"id"`
	Type        string `json:"type"`
	Name        string `json:"name"`
	Account     string `json:"account"`
	Password    string `json:"password"`
	Notes       string `json:"notes"`
	ModelName   string `json:"modelName"`
	Role        string `json:"role"`
	ParentID    string `json:"parentId"`
	ParentLabel string `json:"parentLabel"`
	MainAccountID string `json:"mainAccountId"`
	Phone       string `json:"phone"`
	DocURL      string `json:"docUrl"`
	CurlExample string `json:"curlExample"`
	Link        string `json:"link"`
	CreatedAt   string `json:"createdAt"`
	UpdatedAt   string `json:"updatedAt"`
}

type CreateCredentialInput struct {
	Type        string `json:"type"`
	Name        string `json:"name"`
	Account     string `json:"account"`
	Password    string `json:"password"`
	Notes       string `json:"notes"`
	ModelName   string `json:"modelName"`
	Role        string `json:"role"`
	ParentID    string `json:"parentId"`
	ParentLabel string `json:"parentLabel"`
	MainAccountID string `json:"mainAccountId"`
	Phone       string `json:"phone"`
	DocURL      string `json:"docUrl"`
	CurlExample string `json:"curlExample"`
	Link        string `json:"link"`
}

type UpdateCredentialInput struct {
	ID          string `json:"id"`
	Type        string `json:"type"`
	Name        string `json:"name"`
	Account     string `json:"account"`
	Password    string `json:"password"`
	Notes       string `json:"notes"`
	ModelName   string `json:"modelName"`
	Role        string `json:"role"`
	ParentID    string `json:"parentId"`
	ParentLabel string `json:"parentLabel"`
	MainAccountID string `json:"mainAccountId"`
	Phone       string `json:"phone"`
	DocURL      string `json:"docUrl"`
	CurlExample string `json:"curlExample"`
	Link        string `json:"link"`
}

func NewService(db *database.DB) *Service {
	return &Service{
		db:     db,
		crypto: crypto.NewService(),
	}
}

func formatTime(t time.Time) string {
	return t.Format(time.RFC3339Nano)
}

func (s *Service) SetMasterKey(key []byte) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.masterKey != nil {
		for i := range s.masterKey {
			s.masterKey[i] = 0
		}
	}
	s.masterKey = key
}

func (s *Service) getMasterKey() ([]byte, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if s.masterKey == nil {
		return nil, errors.New("not unlocked")
	}
	return s.masterKey, nil
}

func trimField(value string) string {
	return strings.TrimSpace(value)
}

func (s *Service) encryptField(key []byte, value string) ([]byte, error) {
	return s.crypto.Encrypt(key, []byte(value))
}

func (s *Service) decryptField(key []byte, encrypted []byte) (string, error) {
	if len(encrypted) == 0 {
		return "", nil
	}
	plaintext, err := s.crypto.Decrypt(key, encrypted)
	if err != nil {
		return "", err
	}
	return string(plaintext), nil
}

type credentialFields struct {
	name, account, password, notes string
	modelName, phone, docURL, curlExample, link string
}

func (s *Service) credentialFromMeta(key []byte, meta *database.CredentialMeta) (*Credential, error) {
	name, err := s.decryptField(key, meta.EncryptedName)
	if err != nil {
		return nil, err
	}
	account, err := s.decryptField(key, meta.EncryptedAccount)
	if err != nil {
		return nil, err
	}
	password, err := s.decryptField(key, meta.EncryptedPassword)
	if err != nil {
		return nil, err
	}
	notes, err := s.decryptField(key, meta.EncryptedNotes)
	if err != nil {
		return nil, err
	}
	modelName, err := s.decryptField(key, meta.EncryptedModelName)
	if err != nil {
		return nil, err
	}
	phone, err := s.decryptField(key, meta.EncryptedPhone)
	if err != nil {
		return nil, err
	}
	docURL, err := s.decryptField(key, meta.EncryptedDocURL)
	if err != nil {
		return nil, err
	}
	curlExample, err := s.decryptField(key, meta.EncryptedCurlExample)
	if err != nil {
		return nil, err
	}
	link, err := s.decryptField(key, meta.EncryptedLink)
	if err != nil {
		return nil, err
	}
	parentLabel, err := s.decryptField(key, meta.EncryptedParentLabel)
	if err != nil {
		return nil, err
	}
	mainAccountID, err := s.decryptField(key, meta.EncryptedMainAccountID)
	if err != nil {
		return nil, err
	}

	credType := meta.Type
	if credType == "" {
		credType = TypeLegacy
	}

	return &Credential{
		ID:          meta.ID,
		Type:        credType,
		Name:        name,
		Account:     account,
		Password:    password,
		Notes:       notes,
		ModelName:   modelName,
		Role:        meta.Role,
		ParentID:    meta.ParentID,
		ParentLabel: parentLabel,
		MainAccountID: mainAccountID,
		Phone:       phone,
		DocURL:      docURL,
		CurlExample: curlExample,
		Link:        link,
		CreatedAt:   formatTime(meta.CreatedAt),
		UpdatedAt:   formatTime(meta.UpdatedAt),
	}, nil
}

func (s *Service) encryptCredentialFields(key []byte, fields credentialFields) (encryptedName, encryptedAccount, encryptedPassword, encryptedNotes, encryptedModelName, encryptedPhone, encryptedDocURL, encryptedCurlExample, encryptedLink []byte, err error) {
	encryptedName, err = s.encryptField(key, fields.name)
	if err != nil {
		return
	}
	encryptedAccount, err = s.encryptField(key, fields.account)
	if err != nil {
		return
	}
	encryptedPassword, err = s.encryptField(key, fields.password)
	if err != nil {
		return
	}
	encryptedNotes, err = s.encryptField(key, fields.notes)
	if err != nil {
		return
	}
	encryptedModelName, err = s.encryptField(key, fields.modelName)
	if err != nil {
		return
	}
	encryptedPhone, err = s.encryptField(key, fields.phone)
	if err != nil {
		return
	}
	encryptedDocURL, err = s.encryptField(key, fields.docURL)
	if err != nil {
		return
	}
	encryptedCurlExample, err = s.encryptField(key, fields.curlExample)
	if err != nil {
		return
	}
	encryptedLink, err = s.encryptField(key, fields.link)
	return
}

func normalizeType(value string) string {
	switch strings.ToLower(trimField(value)) {
	case TypeAPI:
		return TypeAPI
	case TypeApp:
		return TypeApp
	case TypeWeb:
		return TypeWeb
	case TypeLegacy, "":
		return TypeLegacy
	default:
		return ""
	}
}

func normalizeRole(value string) string {
	switch strings.ToLower(trimField(value)) {
	case RolePrimary:
		return RolePrimary
	case RoleSub:
		return RoleSub
	default:
		return ""
	}
}

func (s *Service) validateAndNormalize(input CreateCredentialInput, existingID string) (CreateCredentialInput, error) {
	credType := normalizeType(input.Type)
	if credType == "" {
		return input, errors.New("unsupported credential type")
	}
	if credType == TypeLegacy {
		return input, errors.New("cannot create legacy credential type")
	}

	name := trimField(input.Name)
	if name == "" {
		return input, errors.New("credential name is required")
	}

	role := normalizeRole(input.Role)
	parentID := trimField(input.ParentID)
	parentLabel := trimField(input.ParentLabel)

	switch credType {
	case TypeAPI:
		if parentID != "" {
			role = RoleSub
			parent, err := s.db.GetCredential(parentID)
			if err != nil {
				return input, errors.New("parent credential not found")
			}
			if parent.Type != TypeAPI || parent.Role != RolePrimary {
				return input, errors.New("parent must be an API primary account")
			}
			if existingID != "" && parentID == existingID {
				return input, errors.New("credential cannot be its own parent")
			}
		} else if role == "" {
			role = RolePrimary
		} else if role != RolePrimary && role != RoleSub {
			return input, errors.New("invalid API account role")
		}
	case TypeApp, TypeWeb:
		role = ""
		parentID = ""
	}

	// A handwritten parent label only applies to an API sub account that is not attached to a primary account.
	if !(credType == TypeAPI && role == RoleSub && parentID == "") {
		parentLabel = ""
	}

	return CreateCredentialInput{
		Type:        credType,
		Name:        name,
		Account:     trimField(input.Account),
		Password:    input.Password,
		Notes:       input.Notes,
		ModelName:   trimField(input.ModelName),
		Role:        role,
		ParentID:    parentID,
		ParentLabel: parentLabel,
		MainAccountID: trimField(input.MainAccountID),
		Phone:       trimField(input.Phone),
		DocURL:      trimField(input.DocURL),
		CurlExample: input.CurlExample,
		Link:        trimField(input.Link),
	}, nil
}

func (s *Service) Create(input CreateCredentialInput) (*Credential, error) {
	key, err := s.getMasterKey()
	if err != nil {
		return nil, err
	}

	normalized, err := s.validateAndNormalize(input, "")
	if err != nil {
		return nil, err
	}

	fields := credentialFields{
		name:        normalized.Name,
		account:     normalized.Account,
		password:    normalized.Password,
		notes:       normalized.Notes,
		modelName:   normalized.ModelName,
		phone:       normalized.Phone,
		docURL:      normalized.DocURL,
		curlExample: normalized.CurlExample,
		link:        normalized.Link,
	}
	encryptedName, encryptedAccount, encryptedPassword, encryptedNotes, encryptedModelName, encryptedPhone, encryptedDocURL, encryptedCurlExample, encryptedLink, err := s.encryptCredentialFields(key, fields)
	if err != nil {
		return nil, err
	}
	encryptedParentLabel, err := s.encryptField(key, normalized.ParentLabel)
	if err != nil {
		return nil, err
	}
	encryptedMainAccountID, err := s.encryptField(key, normalized.MainAccountID)
	if err != nil {
		return nil, err
	}

	now := time.Now()
	meta := &database.CredentialMeta{
		ID:                   uuid.New().String(),
		Type:                 normalized.Type,
		EncryptedParentLabel: encryptedParentLabel,
		EncryptedMainAccountID: encryptedMainAccountID,
		Role:                 normalized.Role,
		ParentID:             normalized.ParentID,
		EncryptedName:        encryptedName,
		EncryptedAccount:     encryptedAccount,
		EncryptedPassword:    encryptedPassword,
		EncryptedNotes:       encryptedNotes,
		EncryptedModelName:   encryptedModelName,
		EncryptedPhone:       encryptedPhone,
		EncryptedDocURL:      encryptedDocURL,
		EncryptedCurlExample: encryptedCurlExample,
		EncryptedLink:        encryptedLink,
		CreatedAt:            now,
		UpdatedAt:            now,
	}
	if err := s.db.CreateCredential(meta); err != nil {
		return nil, err
	}
	return s.credentialFromMeta(key, meta)
}

func (s *Service) Update(input UpdateCredentialInput) (*Credential, error) {
	key, err := s.getMasterKey()
	if err != nil {
		return nil, err
	}

	meta, err := s.db.GetCredential(input.ID)
	if err != nil {
		return nil, err
	}

	existingType := meta.Type
	if existingType == "" {
		existingType = TypeLegacy
	}

	// Structural fields stay fixed after create.
	updateInput := CreateCredentialInput{
		Type:        existingType,
		Name:        input.Name,
		Account:     input.Account,
		Password:    input.Password,
		Notes:       input.Notes,
		ModelName:   input.ModelName,
		Role:        meta.Role,
		ParentID:    meta.ParentID,
		ParentLabel: input.ParentLabel,
		MainAccountID: input.MainAccountID,
		Phone:       input.Phone,
		DocURL:      input.DocURL,
		CurlExample: input.CurlExample,
		Link:        input.Link,
	}

	if existingType == TypeLegacy {
		name := trimField(updateInput.Name)
		if name == "" {
			return nil, errors.New("credential name is required")
		}
		fields := credentialFields{
			name:     name,
			account:  trimField(updateInput.Account),
			password: updateInput.Password,
			notes:    updateInput.Notes,
		}
		encryptedName, encryptedAccount, encryptedPassword, encryptedNotes, encryptedModelName, encryptedPhone, encryptedDocURL, encryptedCurlExample, encryptedLink, err := s.encryptCredentialFields(key, fields)
		if err != nil {
			return nil, err
		}
		meta.Type = TypeLegacy
		meta.Role = ""
		meta.ParentID = ""
		meta.EncryptedName = encryptedName
		meta.EncryptedAccount = encryptedAccount
		meta.EncryptedPassword = encryptedPassword
		meta.EncryptedNotes = encryptedNotes
		meta.EncryptedModelName = encryptedModelName
		meta.EncryptedPhone = encryptedPhone
		meta.EncryptedDocURL = encryptedDocURL
		meta.EncryptedCurlExample = encryptedCurlExample
		meta.EncryptedLink = encryptedLink
		encryptedMainAccountID, err := s.encryptField(key, trimField(input.MainAccountID))
		if err != nil {
			return nil, err
		}
		meta.EncryptedMainAccountID = encryptedMainAccountID
		meta.UpdatedAt = time.Now()
		if err := s.db.UpdateCredential(meta); err != nil {
			return nil, err
		}
		return s.credentialFromMeta(key, meta)
	}

	normalized, err := s.validateAndNormalize(updateInput, input.ID)
	if err != nil {
		return nil, err
	}

	fields := credentialFields{
		name:        normalized.Name,
		account:     normalized.Account,
		password:    normalized.Password,
		notes:       normalized.Notes,
		modelName:   normalized.ModelName,
		phone:       normalized.Phone,
		docURL:      normalized.DocURL,
		curlExample: normalized.CurlExample,
		link:        normalized.Link,
	}
	encryptedName, encryptedAccount, encryptedPassword, encryptedNotes, encryptedModelName, encryptedPhone, encryptedDocURL, encryptedCurlExample, encryptedLink, err := s.encryptCredentialFields(key, fields)
	if err != nil {
		return nil, err
	}

	encryptedParentLabel, err := s.encryptField(key, normalized.ParentLabel)
	if err != nil {
		return nil, err
	}
	encryptedMainAccountID, err := s.encryptField(key, normalized.MainAccountID)
	if err != nil {
		return nil, err
	}

	meta.Type = normalized.Type
	meta.Role = normalized.Role
	meta.ParentID = normalized.ParentID
	meta.EncryptedParentLabel = encryptedParentLabel
	meta.EncryptedMainAccountID = encryptedMainAccountID
	meta.EncryptedName = encryptedName
	meta.EncryptedAccount = encryptedAccount
	meta.EncryptedPassword = encryptedPassword
	meta.EncryptedNotes = encryptedNotes
	meta.EncryptedModelName = encryptedModelName
	meta.EncryptedPhone = encryptedPhone
	meta.EncryptedDocURL = encryptedDocURL
	meta.EncryptedCurlExample = encryptedCurlExample
	meta.EncryptedLink = encryptedLink
	meta.UpdatedAt = time.Now()

	if err := s.db.UpdateCredential(meta); err != nil {
		return nil, err
	}
	return s.credentialFromMeta(key, meta)
}

func (s *Service) Delete(id string) error {
	return s.db.DeleteCredential(id)
}

func (s *Service) Get(id string) (*Credential, error) {
	key, err := s.getMasterKey()
	if err != nil {
		return nil, err
	}
	meta, err := s.db.GetCredential(id)
	if err != nil {
		return nil, err
	}
	return s.credentialFromMeta(key, meta)
}

func (s *Service) List() ([]*Credential, error) {
	key, err := s.getMasterKey()
	if err != nil {
		return nil, err
	}
	metas, err := s.db.ListCredentials()
	if err != nil {
		return nil, err
	}
	creds := make([]*Credential, 0, len(metas))
	for _, meta := range metas {
		cred, err := s.credentialFromMeta(key, meta)
		if err != nil {
			return nil, err
		}
		creds = append(creds, cred)
	}
	return creds, nil
}
