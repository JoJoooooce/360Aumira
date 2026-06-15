
/* This variable maps the 3D position of some relevants vectors that make up the specific face
   Imagine a face in te 3D space, the variable maps the following points marked with '+', hence 25 in total:
    此变量映射构成特定人脸的一些相关向量的 3D 位置
   想象一下 3D 空间中的一张脸，该变量映射了以下标有 ' +' 的点，因此总共有 25 个：
                                +----+----+----+----+
                                |    |    |    |    |
                                +----+----+----+----+
                                |    |    |    |    |
                                +----+----+----+----+
                                |    |    |    |    |
                                +----+----+----+----+
                                |    |    |    |    |
                                +----+----+----+----+
   With the information of how many points of a face is in the camera vision, one can have an estimation
   of how much of that face is visible (percentage)       
     根据相机视野中人脸有多少点的信息，可以进行估计
   该人脸的可见程度 （百分比）

*/
var faceStructure = {
    ent_video_0: [  new THREE.Vector3( 240,  240, -240),   new THREE.Vector3(240,  240,    0),
            new THREE.Vector3( 240,  240,  240),   new THREE.Vector3(240,    0,  240),
            new THREE.Vector3( 240, -240,  240),   new THREE.Vector3(240, -240,    0),
            new THREE.Vector3( 240, -240, -240),   new THREE.Vector3(240,    0, -240),

            new THREE.Vector3( 240,  -240, 120),   new THREE.Vector3(240,  -120, 240),
            new THREE.Vector3( 240,  120,  240),   new THREE.Vector3(240,   240, 120),
            new THREE.Vector3( 240,  240, -120),   new THREE.Vector3(240,   120, -240),
            new THREE.Vector3( 240, -240, -120),   new THREE.Vector3(240,  -120, -240),

            new THREE.Vector3( 240,  120, -120),   new THREE.Vector3(240,  120,    0),
            new THREE.Vector3( 240,  120,  120),   new THREE.Vector3(240,    0,  120),
            new THREE.Vector3( 240, -120,  120),   new THREE.Vector3(240, -120,    0),
            new THREE.Vector3( 240, -120, -120),   new THREE.Vector3(240,    0, -120),
            new THREE.Vector3( 240 ,   0,   0)],
            
   
    ent_video_1: [  new THREE.Vector3(-240,  240, -240),   new THREE.Vector3(-240,  240,    0),
            new THREE.Vector3(-240,  240,  240),   new THREE.Vector3(-240,    0,  240),
            new THREE.Vector3(-240, -240,  240),   new THREE.Vector3(-240, -240,    0),
            new THREE.Vector3(-240, -240, -240),   new THREE.Vector3(-240,    0, -240),

            new THREE.Vector3( -240,  -240, 120),   new THREE.Vector3(-240,  -120, 240),
            new THREE.Vector3( -240,  120,  240),   new THREE.Vector3(-240,   240, 120),
            new THREE.Vector3( -240,  240, -120),   new THREE.Vector3(-240,   120, -240),
            new THREE.Vector3( -240, -240, -120),   new THREE.Vector3(-240,  -120, -240),
            
            new THREE.Vector3(-240,  120, -120),   new THREE.Vector3(-240,  120,    0),
            new THREE.Vector3(-240,  120,  120),   new THREE.Vector3(-240,    0,  120),
            new THREE.Vector3(-240, -120,  120),   new THREE.Vector3(-240, -120,    0),
            new THREE.Vector3(-240, -120, -120),   new THREE.Vector3(-240,    0, -120),
            new THREE.Vector3(-240 ,   0,   0)],
   
    ent_video_2: [  new THREE.Vector3(-240,  240, -240),   new THREE.Vector3(   0,    240, -240),
            new THREE.Vector3( 240,  240, -240),   new THREE.Vector3( 240,    240,    0),
            new THREE.Vector3( 240,  240,  240),   new THREE.Vector3(   0,    240,  240),
            new THREE.Vector3(-240,  240,  240),   new THREE.Vector3(-240,    240,    0),

            new THREE.Vector3(-240,   240,  120),   new THREE.Vector3(-120,     240,  240),
            new THREE.Vector3( 120,   240,  240),   new THREE.Vector3( 240,     240,  120),
            new THREE.Vector3( 240,   240, -120),   new THREE.Vector3( 120,     240, -240),
            new THREE.Vector3(-240,   240, -120),   new THREE.Vector3(-120,     240, -240),

            new THREE.Vector3(-120,   240, -120),   new THREE.Vector3(   0,    240, -120),
            new THREE.Vector3( 120,   240, -120),   new THREE.Vector3( 120,     240,    0),
            new THREE.Vector3( 120,   240,  120),   new THREE.Vector3(   0,    240,  120),
            new THREE.Vector3(-120,   240,  120),   new THREE.Vector3(-120,     240,    0),
            new THREE.Vector3(   0,  240,   0)],
   
    ent_video_3: [  new THREE.Vector3(-240,  -240, -240),  new THREE.Vector3(   0,   -240, -240),
            new THREE.Vector3( 240,  -240, -240),  new THREE.Vector3( 240,   -240,    0),
            new THREE.Vector3( 240,  -240,  240),  new THREE.Vector3(   0,   -240,  240),
            new THREE.Vector3(-240,  -240,  240),  new THREE.Vector3(-240,   -240,    0),

            new THREE.Vector3(-240,  -240,  120),   new THREE.Vector3(-120,  -240,  240),
            new THREE.Vector3( 120,  -240,  240),   new THREE.Vector3( 240,  -240,  120),
            new THREE.Vector3( 240,  -240, -120),   new THREE.Vector3( 120,  -240, -240),
            new THREE.Vector3(-240,  -240, -120),   new THREE.Vector3(-120,  -240, -240),

            new THREE.Vector3(-120,  -240, -120),  new THREE.Vector3(   0,  -240, -120),
            new THREE.Vector3( 120,  -240, -120),  new THREE.Vector3( 120,   -240,   0),
            new THREE.Vector3( 120,  -240,  120),  new THREE.Vector3(   0,  -240,  120),
            new THREE.Vector3(-120,  -240,  120),  new THREE.Vector3(-120,   -240,   0),
            new THREE.Vector3(   0, -240,   0)],
  
    ent_video_4: [  new THREE.Vector3(-240,  240, -240),   new THREE.Vector3(   0,   240,  -240),
            new THREE.Vector3( 240,  240, -240),   new THREE.Vector3( 240,     0,  -240),
            new THREE.Vector3( 240, -240, -240),   new THREE.Vector3(   0,  -240,  -240),
            new THREE.Vector3(-240, -240, -240),   new THREE.Vector3(-240,     0,  -240),

            new THREE.Vector3(-240,  120, -240),   new THREE.Vector3(-120,  -240,  -240),
            new THREE.Vector3( 120,  240, -240),   new THREE.Vector3( 120,  -240,  -240),
            new THREE.Vector3( 240, -120, -240),   new THREE.Vector3( 240,   120,  -240),
            new THREE.Vector3(-240, -120, -240),   new THREE.Vector3(-120,   240,  -240),

            new THREE.Vector3(-120,  120, -240),   new THREE.Vector3(   0,   120,  -240),
            new THREE.Vector3( 120,  120, -240),   new THREE.Vector3( 120,     0,  -240),
            new THREE.Vector3( 120, -120, -240),   new THREE.Vector3(   0,  -120,  -240),
            new THREE.Vector3(-120, -120, -240),   new THREE.Vector3(-120,     0,  -240),
            new THREE.Vector3(   0,  0, -240)],
   
    ent_video_5: [  new THREE.Vector3(-240,  240, 240),    new THREE.Vector3(   0,   240,   240),
            new THREE.Vector3( 240,  240, 240),    new THREE.Vector3( 240,     0,   240),
            new THREE.Vector3( 240, -240, 240),    new THREE.Vector3(   0,  -240,   240),
            new THREE.Vector3(-240, -240, 240),    new THREE.Vector3(-240,     0,   240),

            new THREE.Vector3(-240,  120,  240),    new THREE.Vector3(-120,  -240,   240),
            new THREE.Vector3( 120,  240,  240),    new THREE.Vector3( 120,  -240,   240),
            new THREE.Vector3( 240, -120,  240),    new THREE.Vector3( 240,   120,   240),
            new THREE.Vector3(-240, -120,  240),    new THREE.Vector3(-120,   240,   240),
 
            new THREE.Vector3(-120,  120,  240),    new THREE.Vector3(   0,   120,   240),
            new THREE.Vector3( 120,  120,  240),    new THREE.Vector3( 120,     0,   240),
            new THREE.Vector3( 120, -120, 240),     new THREE.Vector3(   0,  -120,   240),
            new THREE.Vector3(-120, -120, 240),     new THREE.Vector3(-120,     0,   240),
            new THREE.Vector3(   0,  0, 240)],
  }