# Rebuild numeric glTF surface maps on Windows only when a fabric atlas changes.
param([string[]]$Names=@('garments','bands','drapery','armour','silks'))
Add-Type -AssemblyName PresentationCore
Add-Type -TypeDefinition @'
using System;
public class ClothShader {
  static byte sat(double n) {return (byte)Math.Round(Math.Max(0,Math.Min(255,n*255)));}
  public static byte[] Bake(string name,byte[] a,int w,bool normal) {
    var result=new byte[a.Length];
    Func<int,int,double> h=(x,y)=>{
      int k=3*(Math.Max(0,Math.Min(w-1,y))*w+Math.Max(0,Math.Min(w-1,x)));
      return (a[k]*.3+a[k+1]*.55+a[k+2]*.15)/255;
    };
    int[] ends={156,299,466,628,795,942,1096,1254};
    for(int y=0;y<w;y++) for(int x=0;x<w;x++){
      int i=3*(w*y+x);
      double l=h(x,y), metal=0, rough=.8, strength=.85;
      bool gilt=a[i]>a[i+2]*1.52 && a[i+1]>a[i+2]*1.14 && l>.42;
      if(name=="armour"){
        if(y*2<w){rough=x*2<w?.39:.42;metal=x*2<w?.54:.51;strength=x*2<w?.68:1.33;}
        else if(x*2<w){rough=.54;strength=1.23;}
      } else if(name=="bands"){
        int row=0; while(y*1254>=w*ends[row]) row++;
        if(row<=1){rough=.54;metal=gilt && row==1?.64:0;}
        if(row==2 || row==3){rough=.38;metal=.73;strength=1.3;}
        if(row==4 || row==5){rough=gilt?.44:.7;metal=gilt?.48:0;strength=1.25;}
      } else if(name=="silks"){
        if(y*2<w){rough=gilt?.39:.55;metal=gilt?.4:0;strength=1.11;}
        else if(x*2<w){rough=.66;strength=.72;}
      } else if(name=="drapery"){
        if(y*2>=w && x*2<w){rough=.51;strength=1.05;}
        if(y*2<w && x*2>=w){rough=.58;strength=1.42;}
      } else {
        int id=4*(4*y/w)+4*x/w;
        if(id==5||id==7||id==12||id==15)rough=.56;
        if(id==4 || id==6){rough=.39;metal=.68;strength=1.21;}
        else if(id!=3 && id!=14 && gilt){metal=.46;rough=.46;}
      }
      if(normal){
        double dx=((h(x-1,y)-h(x+1,y))+.55*(h(x-3,y)-h(x+3,y)))*strength;
        double dy=((h(x,y-1)-h(x,y+1))+.55*(h(x,y-3)-h(x,y+3)))*strength;
        double r=.5/Math.Sqrt(1+dx*dx+dy*dy);
        result[i]=sat(.5+dx*r);result[i+1]=sat(.5+dy*r);result[i+2]=sat(.5+r);
      } else {
        double avg=(h(x-2,y)+h(x+2,y)+h(x,y-2)+h(x,y+2))*.25;
        result[i]=sat(1-Math.Max(0,avg-l)*.9);
        result[i+1]=sat(rough+.25*(avg-l)+.13*(.43-l));
        result[i+2]=sat(metal);
      }
    }
    return result;
  }
}
'@
$assets=Join-Path $PSScriptRoot '../../assets/npc-library'
foreach($name in $Names){
    foreach($pass in 'normal','orm'){
        $w=if($pass -eq 'normal'){896}else{512}
        $tex=[Windows.Media.Imaging.BitmapImage]::new()
        $tex.BeginInit()
        $tex.UriSource=[uri](Resolve-Path "$assets/$name.jpg").Path
        $tex.DecodePixelWidth=$w
        $tex.EndInit()
        $pix=[Windows.Media.PixelFormats]::Rgb24
        $inputTex=[Windows.Media.Imaging.FormatConvertedBitmap]::new($tex,$pix,$null,0)
        $bytes=[byte[]]::new(3*$w*$w)
        $inputTex.CopyPixels($bytes,3*$w,0)
        $result=[ClothShader]::Bake($name,$bytes,$w,($pass -eq 'normal'))
        $map=[Windows.Media.Imaging.BitmapSource]::Create($w,$w,96,96,$pix,$null,$result,3*$w)
        $jpg=[Windows.Media.Imaging.JpegBitmapEncoder]::new()
        $jpg.QualityLevel=90
        $jpg.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($map))
        $out=[IO.File]::Create("$assets/$name-$pass.jpg")
        try{$jpg.Save($out)} finally{$out.Dispose()}
    }
}


