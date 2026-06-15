export const Config = {
    // 当前使用的环境 (0 = 本地, 1 = 远程)
    currentEnv: 0,

    // 获取当前环境对应的 URL
    get url(): string {
        switch (this.currentEnv) {
            case 0: // 本地环境
                return 'http://localhost:36001';
            case 1: // 远程环境
                return 'https://10e4-218-2-216-14.ngrok-free.app';
            default:
                console.warn(`未知环境配置: ${this.currentEnv}, 使用默认本地环境`);
                return 'http://localhost:36001';
        }
    }
};