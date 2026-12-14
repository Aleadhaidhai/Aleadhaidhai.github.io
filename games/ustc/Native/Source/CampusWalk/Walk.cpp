#include "Walk.h"
#include "SceneReader.h"
#include "ProceduralMeshComponent.h"
#include "Camera/CameraComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/SkyAtmosphereComponent.h"
#include "Components/SkyLightComponent.h"
#include "Engine/Canvas.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/PlayerStart.h"
#include "InputCoreTypes.h"
#include "Materials/MaterialInterface.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Modules/ModuleManager.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

IMPLEMENT_PRIMARY_GAME_MODULE(FDefaultGameModuleImpl, CampusWalk, "CampusWalk");

namespace
{
    FString ScenePath(const FString& Name) { return FPaths::ProjectContentDir() / TEXT("Scenes") / Name; }
    FString SaveFile() { return FPaths::ProjectSavedDir() / TEXT("CampusStamps.txt"); }
    const TCHAR* Titles[] = { TEXT("East"), TEXT("West"), TEXT("Gaoxin") };
    const TCHAR* Types[] = { TEXT("Lakeside"), TEXT("Library"), TEXT("Canteen"), TEXT("Residence"), TEXT("Sports hall") };
}

AWalkMode::AWalkMode()
{
    DefaultPawnClass=AWalkPawn::StaticClass();
    HUDClass=AWalkHUD::StaticClass();
}

void AWalkMode::InitGame(const FString& MapName, const FString& Options, FString& ErrorMessage)
{
    Super::InitGame(MapName, Options, ErrorMessage);
    GetWorld()->SpawnActor<APlayerStart>(FVector(0,0,180),FRotator::ZeroRotator);
}

AWalkPawn::AWalkPawn()
{
    PrimaryActorTick.bCanEverTick=true;
    UCameraComponent* View=CreateDefaultSubobject<UCameraComponent>(TEXT("View"));
    View->bUsePawnControlRotation=false;
    View->FieldOfView=93;
    SetRootComponent(View);
}

void AWalkPawn::Fail(const FString& Problem)
{
    bFatal=true;
    Status=Problem;
    UE_LOG(LogTemp,Error,TEXT("%s"),*Problem);
}

void AWalkPawn::BeginPlay()
{
    Super::BeginPlay();
    FString Json, Saved;
    if (!FFileHelper::LoadFileToString(Json,*ScenePath(TEXT("tour.json"))) ||
        !FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Json),Tour) || Tour.Num()!=3)
    {
        Fail(TEXT("Cannot load Scenes/tour.json"));
        return;
    }
    if (FFileHelper::LoadFileToString(Saved,*SaveFile())) Stamps=FCString::Atoi(*Saved)&0x7fff;
    Master=LoadObject<UMaterialInterface>(nullptr,TEXT("/Game/WalkMaterials/M_Campus.M_Campus"));
    if (!Master)
    {
        Fail(TEXT("Run Content/Python/init_unreal.py in the editor first."));
        return;
    }
    // Keep geometry and lighting fixed in world space while the pawn moves.
    AActor* Environment=GetWorld()->SpawnActor<AActor>();
    Geometry=NewObject<UProceduralMeshComponent>(Environment);
    Environment->SetRootComponent(Geometry);
    Geometry->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Geometry->RegisterComponent();
    Sun=NewObject<UDirectionalLightComponent>(Environment);
    Sun->SetMobility(EComponentMobility::Movable);
    Sun->SetAtmosphereSunLight(true);
    Sun->RegisterComponent();
    UpdateSun();
    USkyAtmosphereComponent* Air=NewObject<USkyAtmosphereComponent>(Environment);
    Air->RegisterComponent();
    USkyLightComponent* Fill=NewObject<USkyLightComponent>(Environment);
    Fill->SetMobility(EComponentMobility::Movable);
    Fill->SetRealTimeCaptureEnabled(true);
    Fill->RegisterComponent();
    SwitchTo(0);
}

void AWalkPawn::UpdateSun()
{
    Sun->SetWorldRotation(FRotator(bEvening?-7:-46,124,0));
    Sun->SetIntensity(bEvening?2.4f:12.f);
    Sun->SetLightColor(bEvening?FLinearColor(1,.44,.21):FLinearColor(1,.93,.81));
}

void AWalkPawn::SwitchTo(int32 Index)
{
    if (!Tour.IsValidIndex(Index)) return;
    LevelIndex=Index;
    Campus=Tour[Index]->AsObject();
    const FString File=Campus->GetStringField(TEXT("id"))+TEXT(".glb");
    if (!ReadWalkScene(ScenePath(File),Geometry,Master))
    {
        Fail(FString(TEXT("Cannot load the scene: "))+File);
        return;
    }
    const auto& Spawn=Campus->GetArrayField(TEXT("spawn"));
    Position=FVector2D(Spawn[0]->AsNumber(),Spawn[1]->AsNumber());
    TargetIndex=0;
    for (int32 I=0;I<5;++I)
    {
        if (!(Stamps & (1<<(5*Index+I)))) { TargetIndex=I; break; }
    }
    Yaw=Index==1?-12:0;
    Pitch=Index==2?15:7;
    UpdateCamera();
}

void AWalkPawn::GoToSpot()
{
    const auto& S=Campus->GetArrayField(TEXT("stops"))[TargetIndex]->AsArray();
    Position=FVector2D(S[2]->AsNumber(),S[3]->AsNumber());
    Yaw=FMath::RadiansToDegrees(float(S[4]->AsNumber()));
    Pitch=TargetIndex==1?29:8;
}

void AWalkPawn::UpdateCamera()
{
    SetActorLocationAndRotation(FVector(-100*Position.Y,100*Position.X,176),FRotator(Pitch,Yaw,0));
}

bool AWalkPawn::IsOpen(double X,double Z) const
{
    if (FMath::Abs(X)>49 || FMath::Abs(Z)>46) return false;
    for (const auto& V:Campus->GetArrayField(TEXT("walls")))
    {
        const auto& B=V->AsArray();
        if (FMath::Abs(X-B[0]->AsNumber())<.32+.5*B[2]->AsNumber() &&
            FMath::Abs(Z-B[1]->AsNumber())<.32+.5*B[3]->AsNumber()) return false;
    }
    for (const auto& V:Campus->GetArrayField(TEXT("lakes")))
    {
        const auto& B=V->AsArray();
        if (FMath::Square((X-B[0]->AsNumber())/(B[2]->AsNumber()+.48))+
            FMath::Square((Z-B[1]->AsNumber())/(B[3]->AsNumber()+.48))<1.) return false;
    }
    for (const auto& V:Campus->GetArrayField(TEXT("trees")))
    {
        const auto& B=V->AsArray();
        if (FMath::Square(X-B[0]->AsNumber())+FMath::Square(Z-B[1]->AsNumber())<
            FMath::Square(.23+B[2]->AsNumber()*.022)) return false;
    }
    return true;
}

void AWalkPawn::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    APlayerController* PC=Cast<APlayerController>(GetController());
    if (!PC || bFatal || !Campus) return;
    if (PC->WasInputKeyJustPressed(EKeys::One)) SwitchTo(0);
    if (PC->WasInputKeyJustPressed(EKeys::Two)) SwitchTo(1);
    if (PC->WasInputKeyJustPressed(EKeys::Three)) SwitchTo(2);
    if (bFatal) return;
    if (PC->WasInputKeyJustPressed(EKeys::T)) { bEvening=!bEvening;UpdateSun(); }
    if (PC->WasInputKeyJustPressed(EKeys::Tab)) TargetIndex=(TargetIndex+1)%5;
    if (PC->WasInputKeyJustPressed(EKeys::F)) GoToSpot();
    float DX=0,DY=0;
    PC->GetInputMouseDelta(DX,DY);
    Yaw+=DX*.17f;
    Pitch=FMath::Clamp(Pitch+DY*.17f,-78.f,83.f);
    const float R=FMath::DegreesToRadians(Yaw);
    const double Side=PC->IsInputKeyDown(EKeys::D)-PC->IsInputKeyDown(EKeys::A);
    const double Forward=PC->IsInputKeyDown(EKeys::W)-PC->IsInputKeyDown(EKeys::S);
    const FVector2D Heading(FMath::Sin(R),-FMath::Cos(R));
    const FVector2D Movement=Heading*Forward+FVector2D(-Heading.Y,Heading.X)*Side;
    const FVector2D Step=Movement.GetSafeNormal()*FMath::Min(.1f,DeltaSeconds)*(PC->IsInputKeyDown(EKeys::LeftShift)?8.4:4.5)/5.;
    for (int32 I=0;I<5;I++)
    {
        if (IsOpen(Position.X+Step.X,Position.Y)) Position.X+=Step.X;
        if (IsOpen(Position.X,Position.Y+Step.Y)) Position.Y+=Step.Y;
    }
    UpdateCamera();
    MessageSeconds-=DeltaSeconds;
    if (MessageSeconds<0) Notice.Empty();
    const auto& Stops=Campus->GetArrayField(TEXT("stops"));
    int32 Total=0;
    for (int32 I=0;I<15;++I) Total+=(Stamps>>I)&1;
    for (int32 I=0;I<5;++I)
    {
        const auto& S=Stops[I]->AsArray();
        const FVector2D To=FVector2D(S[2]->AsNumber(),S[3]->AsNumber())-Position;
        const int32 Bit=1<<(LevelIndex*5+I);
        if (To.Size()<=4.2 && PC->WasInputKeyJustPressed(EKeys::E))
        {
            if (!(Stamps&Bit)) ++Total;
            Stamps|=Bit;
            Notice=S[0]->AsString()+TEXT("   ")+S[5]->AsString();
            if (!FFileHelper::SaveStringToFile(FString::FromInt(Stamps),*SaveFile())) Notice+=TEXT(" (save failed)");
            MessageSeconds=5;
            for(int32 J=1;J<=5;++J)
            {
                const int32 Next=(I+J)%5;
                if (!(Stamps&(1<<(LevelIndex*5+Next)))) { TargetIndex=Next;break; }
            }
        }
        if (I==TargetIndex)
        {
            const float Turn=FRotator::NormalizeAxis(FMath::RadiansToDegrees(float(FMath::Atan2(To.X,-To.Y)))-Yaw);
            Destination=FString::Printf(TEXT("%s   %.0f m    %s    %s"),(I==0&&LevelIndex==2)?TEXT("Gate"):Types[I],To.Size(),
                 To.Size()<=4.2?TEXT("[E]"):FMath::Abs(Turn)<10?TEXT("Ahead"):Turn>0?TEXT("Right"):TEXT("Left"),
                 (Stamps&Bit)?TEXT("Collected"):TEXT(""));
        }
    }
    Status=FString::Printf(TEXT("USTC   /   %s     %d / 15     %s"),Titles[LevelIndex],Total,Total==15?TEXT("Complete!"):TEXT(""));
}

void AWalkHUD::DrawHUD()
{
    Super::DrawHUD();
    const AWalkPawn* P=PlayerOwner?Cast<AWalkPawn>(PlayerOwner->GetPawn()):nullptr;
    if (!P || !Canvas) return;
    DrawRect(FLinearColor(.01f,.04f,.065f,.76f),24,24,470,94);
    DrawText(P->Status,FLinearColor::White,42,39,nullptr,1.35f);
    DrawText(P->Destination,FLinearColor(1,.76,.29),42,76,nullptr,1.25f);
    DrawRect(FLinearColor(.01f,.04f,.065f,.76f),0,Canvas->SizeY-54,Canvas->SizeX,54);
    DrawText(TEXT("WASD  Walk    Shift  Run    1/2/3  Campus    Tab  Target    F  Travel    E  Stamp    T  Light"),FLinearColor::White,30,Canvas->SizeY-38,nullptr,1.1f);
    if (!P->Notice.IsEmpty()) DrawText(P->Notice,FLinearColor::White,34,Canvas->SizeY-106,nullptr,1.12f);
}
