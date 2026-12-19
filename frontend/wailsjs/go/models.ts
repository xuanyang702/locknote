export namespace attachments {
	
	export class Attachment {
	    id: string;
	    originalName: string;
	    mimeType: string;
	    size: number;
	    width: number;
	    height: number;
	    cipherPath: string;
	    sha256: string;
	    favorite: boolean;
	    createdAt: string;
	    updatedAt: string;
	    deletedAt?: string;
	    referenceCount: number;
	
	    static createFrom(source: any = {}) {
	        return new Attachment(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.originalName = source["originalName"];
	        this.mimeType = source["mimeType"];
	        this.size = source["size"];
	        this.width = source["width"];
	        this.height = source["height"];
	        this.cipherPath = source["cipherPath"];
	        this.sha256 = source["sha256"];
	        this.favorite = source["favorite"];
	        this.createdAt = source["createdAt"];
	        this.updatedAt = source["updatedAt"];
	        this.deletedAt = source["deletedAt"];
	        this.referenceCount = source["referenceCount"];
	    }
	}

}

export namespace core {
	
	export class SetupResult {
	    dataKey: string;
	
	    static createFrom(source: any = {}) {
	        return new SetupResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dataKey = source["dataKey"];
	    }
	}

}

export namespace credentials {
	
	export class CreateCredentialInput {
	    type: string;
	    name: string;
	    account: string;
	    password: string;
	    notes: string;
	    modelName: string;
	    role: string;
	    parentId: string;
	    parentLabel: string;
	    mainAccountId: string;
	    phone: string;
	    docUrl: string;
	    curlExample: string;
	    link: string;
	
	    static createFrom(source: any = {}) {
	        return new CreateCredentialInput(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.name = source["name"];
	        this.account = source["account"];
	        this.password = source["password"];
	        this.notes = source["notes"];
	        this.modelName = source["modelName"];
	        this.role = source["role"];
	        this.parentId = source["parentId"];
	        this.parentLabel = source["parentLabel"];
	        this.mainAccountId = source["mainAccountId"];
	        this.phone = source["phone"];
	        this.docUrl = source["docUrl"];
	        this.curlExample = source["curlExample"];
	        this.link = source["link"];
	    }
	}
	export class Credential {
	    id: string;
	    type: string;
	    name: string;
	    account: string;
	    password: string;
	    notes: string;
	    modelName: string;
	    role: string;
	    parentId: string;
	    parentLabel: string;
	    mainAccountId: string;
	    phone: string;
	    docUrl: string;
	    curlExample: string;
	    link: string;
	    createdAt: string;
	    updatedAt: string;
	
	    static createFrom(source: any = {}) {
	        return new Credential(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.type = source["type"];
	        this.name = source["name"];
	        this.account = source["account"];
	        this.password = source["password"];
	        this.notes = source["notes"];
	        this.modelName = source["modelName"];
	        this.role = source["role"];
	        this.parentId = source["parentId"];
	        this.parentLabel = source["parentLabel"];
	        this.mainAccountId = source["mainAccountId"];
	        this.phone = source["phone"];
	        this.docUrl = source["docUrl"];
	        this.curlExample = source["curlExample"];
	        this.link = source["link"];
	        this.createdAt = source["createdAt"];
	        this.updatedAt = source["updatedAt"];
	    }
	}
	export class UpdateCredentialInput {
	    id: string;
	    type: string;
	    name: string;
	    account: string;
	    password: string;
	    notes: string;
	    modelName: string;
	    role: string;
	    parentId: string;
	    parentLabel: string;
	    mainAccountId: string;
	    phone: string;
	    docUrl: string;
	    curlExample: string;
	    link: string;
	
	    static createFrom(source: any = {}) {
	        return new UpdateCredentialInput(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.type = source["type"];
	        this.name = source["name"];
	        this.account = source["account"];
	        this.password = source["password"];
	        this.notes = source["notes"];
	        this.modelName = source["modelName"];
	        this.role = source["role"];
	        this.parentId = source["parentId"];
	        this.parentLabel = source["parentLabel"];
	        this.mainAccountId = source["mainAccountId"];
	        this.phone = source["phone"];
	        this.docUrl = source["docUrl"];
	        this.curlExample = source["curlExample"];
	        this.link = source["link"];
	    }
	}

}

export namespace database {
	
	export class Settings {
	    autoLockMinutes: number;
	    lockOnMinimize: boolean;
	    lockOnSleep: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Settings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.autoLockMinutes = source["autoLockMinutes"];
	        this.lockOnMinimize = source["lockOnMinimize"];
	        this.lockOnSleep = source["lockOnSleep"];
	    }
	}

}

export namespace main {
	
	export class PasswordLockResult {
	    success: boolean;
	    code: string;
	
	    static createFrom(source: any = {}) {
	        return new PasswordLockResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.success = source["success"];
	        this.code = source["code"];
	    }
	}
	export class PasswordLockStatus {
	    supported: boolean;
	    disabled: boolean;
	
	    static createFrom(source: any = {}) {
	        return new PasswordLockStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.supported = source["supported"];
	        this.disabled = source["disabled"];
	    }
	}
	export class TouchIDStatus {
	    supported: boolean;
	    available: boolean;
	    lockout: boolean;
	    enabled: boolean;
	
	    static createFrom(source: any = {}) {
	        return new TouchIDStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.supported = source["supported"];
	        this.available = source["available"];
	        this.lockout = source["lockout"];
	        this.enabled = source["enabled"];
	    }
	}
	export class TouchIDUnlockResult {
	    success: boolean;
	    code: string;
	
	    static createFrom(source: any = {}) {
	        return new TouchIDUnlockResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.success = source["success"];
	        this.code = source["code"];
	    }
	}

}

export namespace notebooks {
	
	export class Notebook {
	    id: string;
	    name: string;
	    icon: string;
	    sortOrder: number;
	    pinned: boolean;
	    createdAt: string;
	    updatedAt: string;
	
	    static createFrom(source: any = {}) {
	        return new Notebook(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.icon = source["icon"];
	        this.sortOrder = source["sortOrder"];
	        this.pinned = source["pinned"];
	        this.createdAt = source["createdAt"];
	        this.updatedAt = source["updatedAt"];
	    }
	}

}

export namespace notes {
	
	export class Tag {
	    id: string;
	    name: string;
	    color: string;
	
	    static createFrom(source: any = {}) {
	        return new Tag(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.color = source["color"];
	    }
	}
	export class Note {
	    id: string;
	    title: string;
	    content: string;
	    createdAt: string;
	    updatedAt: string;
	    pinned: boolean;
	    deletedAt?: string;
	    notebookId?: string;
	    tags: Tag[];
	
	    static createFrom(source: any = {}) {
	        return new Note(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.content = source["content"];
	        this.createdAt = source["createdAt"];
	        this.updatedAt = source["updatedAt"];
	        this.pinned = source["pinned"];
	        this.deletedAt = source["deletedAt"];
	        this.notebookId = source["notebookId"];
	        this.tags = this.convertValues(source["tags"], Tag);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ListResult {
	    notes: Note[];
	    total: number;
	    undecryptable: number;
	
	    static createFrom(source: any = {}) {
	        return new ListResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.notes = this.convertValues(source["notes"], Note);
	        this.total = source["total"];
	        this.undecryptable = source["undecryptable"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	

}

export namespace smartviews {
	
	export class FilterCondition {
	    field: string;
	    operator: string;
	    value: string;
	
	    static createFrom(source: any = {}) {
	        return new FilterCondition(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.field = source["field"];
	        this.operator = source["operator"];
	        this.value = source["value"];
	    }
	}
	export class Filter {
	    conditions?: FilterCondition[];
	    tagIds?: string[];
	    notebookId?: string;
	    daysRecent?: number;
	    searchQuery?: string;
	
	    static createFrom(source: any = {}) {
	        return new Filter(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.conditions = this.convertValues(source["conditions"], FilterCondition);
	        this.tagIds = source["tagIds"];
	        this.notebookId = source["notebookId"];
	        this.daysRecent = source["daysRecent"];
	        this.searchQuery = source["searchQuery"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class SmartView {
	    id: string;
	    name: string;
	    icon: string;
	    filter: Filter;
	    sortOrder: number;
	
	    static createFrom(source: any = {}) {
	        return new SmartView(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.icon = source["icon"];
	        this.filter = this.convertValues(source["filter"], Filter);
	        this.sortOrder = source["sortOrder"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace tags {
	
	export class Tag {
	    id: string;
	    name: string;
	    color: string;
	
	    static createFrom(source: any = {}) {
	        return new Tag(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.color = source["color"];
	    }
	}

}

export namespace todos {
	
	export class Subtask {
	    id: string;
	    todoId: string;
	    title: string;
	    completed: boolean;
	    sortOrder: number;
	    createdAt: string;
	    updatedAt: string;
	    completedAt?: string;
	
	    static createFrom(source: any = {}) {
	        return new Subtask(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.todoId = source["todoId"];
	        this.title = source["title"];
	        this.completed = source["completed"];
	        this.sortOrder = source["sortOrder"];
	        this.createdAt = source["createdAt"];
	        this.updatedAt = source["updatedAt"];
	        this.completedAt = source["completedAt"];
	    }
	}
	export class Todo {
	    id: string;
	    title: string;
	    completed: boolean;
	    priority: string;
	    dueAt?: string;
	    sortOrder: number;
	    createdAt: string;
	    updatedAt: string;
	    completedAt?: string;
	    subtasks: Subtask[];
	
	    static createFrom(source: any = {}) {
	        return new Todo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.completed = source["completed"];
	        this.priority = source["priority"];
	        this.dueAt = source["dueAt"];
	        this.sortOrder = source["sortOrder"];
	        this.createdAt = source["createdAt"];
	        this.updatedAt = source["updatedAt"];
	        this.completedAt = source["completedAt"];
	        this.subtasks = this.convertValues(source["subtasks"], Subtask);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

