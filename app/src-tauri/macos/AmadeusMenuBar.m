#import <AppKit/AppKit.h>
#import <CoreText/CoreText.h>
#import <QuartzCore/QuartzCore.h>

typedef void (*AmadeusMenuBarCallback)(int action, void *context, double x, double y, double width, double height);

enum {
  AmadeusActionPrevious = 0,
  AmadeusActionTogglePlayback = 1,
  AmadeusActionNext = 2,
  AmadeusActionOpenMiniPlayer = 3,
  AmadeusActionToggleMainWindow = 4,
  AmadeusActionExit = 5,
};

static const CGFloat AmadeusResidentWidth = 318.0;
static const CGFloat AmadeusCompactWidth = 172.0;
static const CGFloat AmadeusInstrumentWidth = 170.0;
static const CGFloat AmadeusWorldLineWidth = 90.0;
static const CGFloat AmadeusInstrumentWingWidth = 40.0;
static const CGFloat AmadeusResidentLeftWidth = 132.0;
static const CGFloat AmadeusMarqueeGap = 48.0;
static const NSTimeInterval AmadeusHoverDelay = 0.08;
static const NSTimeInterval AmadeusLeaveDelay = 0.50;
static const NSTimeInterval AmadeusWorldLineFrameInterval = 1.0 / 60.0;
static const NSTimeInterval AmadeusWorldLineRestInterval = 1.15;
static const NSUInteger AmadeusWorldLineBurstFrames = 18;
static NSString *const AmadeusSteinsGateWorldLine = @"1.048596";

static void AmadeusRegisterBundledFonts(void) {
  static dispatch_once_t onceToken;
  dispatch_once(&onceToken, ^{
    NSArray<NSString *> *fontNames = @[@"DSEG7ClassicMini-Bold"];
    for (NSString *fontName in fontNames) {
      NSURL *fontURL = [NSBundle.mainBundle URLForResource:fontName withExtension:@"ttf" subdirectory:@"fonts"];
      if (!fontURL) continue;
      CFErrorRef error = NULL;
      CTFontManagerRegisterFontsForURL((__bridge CFURLRef)fontURL, kCTFontManagerScopeProcess, &error);
      if (error) CFRelease(error);
    }
  });
}

static NSArray<NSString *> *AmadeusCanonicalWorldLines(void) {
  static NSArray<NSString *> *worldLines;
  static dispatch_once_t onceToken;
  dispatch_once(&onceToken, ^{
    worldLines = @[
      @"0.000000", @"0.571024", @"0.571015", @"0.571046",
      @"0.523299", @"0.456903", @"0.409420", @"0.337187",
      @"0.334581", @"1.130426", @"1.130205", @"1.130212",
      @"1.130238", @"1.129848", @"0.275349", @"2.615074",
      AmadeusSteinsGateWorldLine, @"1.048728", @"3.130238", @"3.182879",
      @"3.372329", @"3.406288", @"3.600104", @"3.667293",
    ];
  });
  return worldLines;
}

@class AmadeusStatusController;

@interface AmadeusWorldLineFrameView : NSView
@property(nonatomic) NSInteger playbackState;
@property(nonatomic) BOOL reduceMotion;
@property(nonatomic) BOOL shifting;
@property(nonatomic, copy) NSString *worldLine;
@end

@interface AmadeusStatusView : NSView
@property(nonatomic, weak) AmadeusStatusController *controller;
@end

@interface AmadeusStatusController : NSObject
@property(nonatomic, strong) NSStatusItem *statusItem;
@property(nonatomic, strong) AmadeusStatusView *rootView;
@property(nonatomic, strong) NSView *titleClipView;
@property(nonatomic, strong) NSTextField *titleLabel;
@property(nonatomic, strong) NSView *controlsView;
@property(nonatomic, strong) NSButton *previousButton;
@property(nonatomic, strong) NSButton *toggleButton;
@property(nonatomic, strong) NSButton *nextButton;
@property(nonatomic, strong) AmadeusWorldLineFrameView *worldLineFrameView;
@property(nonatomic, strong) NSButton *worldLineButton;
@property(nonatomic, strong) NSMenu *contextMenu;
@property(nonatomic, copy) NSString *displayTitle;
@property(nonatomic, copy) NSString *stableWorldLine;
@property(nonatomic) BOOL resident;
@property(nonatomic) BOOL reduceMotion;
@property(nonatomic) BOOL mouseInside;
@property(nonatomic) NSUInteger hoverGeneration;
@property(nonatomic) NSUInteger worldLineGeneration;
@property(nonatomic) NSInteger playbackState;
@property(nonatomic) AmadeusMenuBarCallback callback;
@property(nonatomic) void *callbackContext;
- (instancetype)initWithIconData:(NSData *)iconData callback:(AmadeusMenuBarCallback)callback context:(void *)context;
- (void)setResident:(BOOL)resident reduceMotion:(BOOL)reduceMotion;
- (void)updateTitle:(NSString *)title playbackState:(NSInteger)playbackState reduceMotion:(BOOL)reduceMotion;
- (void)mouseDidEnter;
- (void)mouseDidExit;
- (void)openMiniPlayer;
- (void)showContextMenu:(NSEvent *)event;
- (void)startWorldLineAnimation;
- (void)stopWorldLineAnimationResetting:(BOOL)reset;
- (void)runWorldLineBurstFrame:(NSUInteger)frame target:(NSString *)target generation:(NSUInteger)generation;
@end

@implementation AmadeusWorldLineFrameView

- (instancetype)initWithFrame:(NSRect)frameRect {
  self = [super initWithFrame:frameRect];
  if (!self) return nil;
  _worldLine = AmadeusSteinsGateWorldLine;
  return self;
}

- (NSView *)hitTest:(NSPoint)point {
  (void)point;
  return nil;
}

- (void)setPlaybackState:(NSInteger)playbackState {
  if (_playbackState == playbackState) return;
  _playbackState = playbackState;
  self.needsDisplay = YES;
}

- (void)setReduceMotion:(BOOL)reduceMotion {
  if (_reduceMotion == reduceMotion) return;
  _reduceMotion = reduceMotion;
  self.needsDisplay = YES;
}

- (void)setShifting:(BOOL)shifting {
  if (_shifting == shifting) return;
  _shifting = shifting;
  self.needsDisplay = YES;
}

- (void)setWorldLine:(NSString *)worldLine {
  if ([_worldLine isEqualToString:worldLine]) return;
  _worldLine = [worldLine copy];
  self.needsDisplay = YES;
}

- (void)viewDidChangeEffectiveAppearance {
  [super viewDidChangeEffectiveAppearance];
  self.needsDisplay = YES;
}

- (void)drawRect:(NSRect)dirtyRect {
  (void)dirtyRect;
  BOOL playing = _playbackState == 2;
  BOOL stopped = _playbackState == 0;
  BOOL skuldUnlocked = stopped && [_worldLine isEqualToString:AmadeusSteinsGateWorldLine];
  CGFloat liveAlpha = playing ? 0.72 : 0.42;
  NSRect frame = NSInsetRect(self.bounds, 1.0, 2.5);
  CGFloat left = NSMinX(frame);
  CGFloat right = NSMaxX(frame);
  CGFloat bottom = NSMinY(frame);
  CGFloat top = NSMaxY(frame);
  CGFloat corner = 4.0;
  CGFloat centerLeft = left + AmadeusInstrumentWingWidth;
  CGFloat centerRight = right - AmadeusInstrumentWingWidth;

  NSBezierPath *brackets = [NSBezierPath bezierPath];
  [brackets moveToPoint:NSMakePoint(left, bottom + corner)];
  [brackets lineToPoint:NSMakePoint(left, bottom)];
  [brackets lineToPoint:NSMakePoint(left + corner, bottom)];
  [brackets moveToPoint:NSMakePoint(right - corner, bottom)];
  [brackets lineToPoint:NSMakePoint(right, bottom)];
  [brackets lineToPoint:NSMakePoint(right, bottom + corner)];
  [brackets moveToPoint:NSMakePoint(left, top - corner)];
  [brackets lineToPoint:NSMakePoint(left, top)];
  [brackets lineToPoint:NSMakePoint(left + corner, top)];
  [brackets moveToPoint:NSMakePoint(right - corner, top)];
  [brackets lineToPoint:NSMakePoint(right, top)];
  [brackets lineToPoint:NSMakePoint(right, top - corner)];
  brackets.lineWidth = 0.9;
  [[NSColor.labelColor colorWithAlphaComponent:playing ? 0.52 : 0.30] setStroke];
  [brackets stroke];

  NSBezierPath *bays = [NSBezierPath bezierPath];
  [bays moveToPoint:NSMakePoint(centerLeft, bottom + 1.0)];
  [bays lineToPoint:NSMakePoint(centerLeft, top - 1.0)];
  [bays moveToPoint:NSMakePoint(centerRight, bottom + 1.0)];
  [bays lineToPoint:NSMakePoint(centerRight, top - 1.0)];
  for (NSUInteger row = 1; row < 3; row += 1) {
    CGFloat y = bottom + (top - bottom) * ((CGFloat)row / 3.0);
    [bays moveToPoint:NSMakePoint(left + 2.0, y)];
    [bays lineToPoint:NSMakePoint(centerLeft - 2.0, y)];
    [bays moveToPoint:NSMakePoint(centerRight + 2.0, y)];
    [bays lineToPoint:NSMakePoint(right - 2.0, y)];
  }
  bays.lineWidth = 0.55;
  [[NSColor.labelColor colorWithAlphaComponent:playing ? 0.24 : 0.14] setStroke];
  [bays stroke];

  NSBezierPath *scale = [NSBezierPath bezierPath];
  NSUInteger divisions = 8;
  for (NSUInteger index = 1; index < divisions; index += 1) {
    CGFloat x = centerLeft + (centerRight - centerLeft) * ((CGFloat)index / divisions);
    CGFloat tick = index == divisions / 2 ? 2.0 : 1.2;
    [scale moveToPoint:NSMakePoint(x, bottom)];
    [scale lineToPoint:NSMakePoint(x, bottom + tick)];
    [scale moveToPoint:NSMakePoint(x, top)];
    [scale lineToPoint:NSMakePoint(x, top - tick)];
  }
  scale.lineWidth = 0.65;
  [[NSColor.labelColor colorWithAlphaComponent:playing ? 0.30 : 0.16] setStroke];
  [scale stroke];

  CGFloat center = (centerLeft + centerRight) / 2.0;
  NSBezierPath *calibration = [NSBezierPath bezierPath];
  [calibration moveToPoint:NSMakePoint(center, bottom)];
  [calibration lineToPoint:NSMakePoint(center, bottom + 2.0)];
  [calibration moveToPoint:NSMakePoint(center, top)];
  [calibration lineToPoint:NSMakePoint(center, top - 2.0)];
  calibration.lineWidth = 0.8;
  [[NSColor.labelColor colorWithAlphaComponent:playing ? 0.34 : 0.18] setStroke];
  [calibration stroke];

  NSFont *displayFont = [NSFont fontWithName:@"DSEG7ClassicMini-Bold" size:14.0]
    ?: [NSFont monospacedDigitSystemFontOfSize:14.0 weight:NSFontWeightBold];
  NSString *instrumentReading = _worldLine;
  if (_worldLine.length >= 2 && [_worldLine characterAtIndex:1] == '.') {
    instrumentReading = [_worldLine stringByReplacingCharactersInRange:NSMakeRange(1, 1) withString:@" ."];
  }
  NSAttributedString *reading = [[NSAttributedString alloc] initWithString:instrumentReading attributes:@{
    NSFontAttributeName: displayFont,
    NSForegroundColorAttributeName: NSColor.labelColor,
    NSKernAttributeName: @0.0,
  }];
  CGFloat readingX = centerLeft + (centerRight - centerLeft - reading.size.width) / 2.0;
  [reading drawAtPoint:NSMakePoint(round(readingX * 2.0) / 2.0, 2.8)];

  NSFont *microFont = [NSFont monospacedSystemFontOfSize:4.7 weight:NSFontWeightSemibold];
  NSDictionary<NSAttributedStringKey, id> *microAttributes = @{
    NSFontAttributeName: microFont,
    NSForegroundColorAttributeName: [NSColor.labelColor colorWithAlphaComponent:liveAlpha],
    NSKernAttributeName: @0.12,
  };
  CGFloat rowTop = bottom + 10.1;
  CGFloat rowMiddle = bottom + 5.0;
  CGFloat rowBottom = bottom - 0.1;
  CGFloat leftText = left + 3.0;
  CGFloat rightText = centerRight + 3.0;

  [@"FGL/001" drawAtPoint:NSMakePoint(leftText, rowTop) withAttributes:microAttributes];
  NSString *field = @"?";
  if ([_worldLine isEqualToString:AmadeusSteinsGateWorldLine]) field = @"SG";
  else if ([_worldLine hasPrefix:@"0"]) field = @"α";
  else if ([_worldLine hasPrefix:@"1"]) field = @"β";
  else if ([_worldLine hasPrefix:@"2"]) field = @"γ";
  else if ([_worldLine hasPrefix:@"3"]) field = @"δ";
  [[NSString stringWithFormat:@"DVG/AF:%@", field] drawAtPoint:NSMakePoint(leftText, rowMiddle) withAttributes:microAttributes];

  NSDictionary<NSAttributedStringKey, id> *signalAttributes = @{
    NSFontAttributeName: microFont,
    NSForegroundColorAttributeName: [NSColor.labelColor colorWithAlphaComponent:_shifting ? 0.95 : liveAlpha],
    NSKernAttributeName: @0.12,
  };
  NSAttributedString *rs = [[NSAttributedString alloc] initWithString:@"RS" attributes:signalAttributes];
  [rs drawAtPoint:NSMakePoint(leftText, rowBottom)];
  NSRect rsLampRect = NSMakeRect(centerLeft - 5.2, rowBottom + 1.4, 2.2, 2.2);
  NSBezierPath *rsLamp = [NSBezierPath bezierPathWithOvalInRect:rsLampRect];
  if (_shifting) {
    [[NSColor.labelColor colorWithAlphaComponent:0.95] setFill];
    [rsLamp fill];
  } else {
    [[NSColor.labelColor colorWithAlphaComponent:0.42] setStroke];
    rsLamp.lineWidth = 0.55;
    [rsLamp stroke];
  }

  [@"WL/D-MAIL" drawAtPoint:NSMakePoint(rightText, rowTop) withAttributes:signalAttributes];
  NSAttributedString *tx = [[NSAttributedString alloc] initWithString:_shifting ? @"●" : @"○" attributes:signalAttributes];
  [tx drawAtPoint:NSMakePoint(right - 3.0 - tx.size.width, rowTop)];
  [(_shifting ? @"IBN>*" : @"IBN>") drawAtPoint:NSMakePoint(rightText, rowMiddle) withAttributes:microAttributes];

  NSDictionary<NSAttributedStringKey, id> *skuldAttributes = @{
    NSFontAttributeName: microFont,
    NSForegroundColorAttributeName: [NSColor.labelColor colorWithAlphaComponent:skuldUnlocked ? 0.96 : 0.30],
    NSKernAttributeName: @0.12,
  };
  NSAttributedString *skuld = [[NSAttributedString alloc] initWithString:skuldUnlocked ? @"[SKULD]" : @"SKULD" attributes:skuldAttributes];
  [skuld drawAtPoint:NSMakePoint(rightText, rowBottom)];

}

@end

@implementation AmadeusStatusView
- (void)updateTrackingAreas {
  [super updateTrackingAreas];
  for (NSTrackingArea *area in self.trackingAreas) {
    [self removeTrackingArea:area];
  }
  NSTrackingAreaOptions options = NSTrackingMouseEnteredAndExited | NSTrackingActiveAlways | NSTrackingInVisibleRect;
  [self addTrackingArea:[[NSTrackingArea alloc] initWithRect:NSZeroRect options:options owner:self userInfo:nil]];
}
- (void)mouseEntered:(NSEvent *)event { [self.controller mouseDidEnter]; }
- (void)mouseExited:(NSEvent *)event { [self.controller mouseDidExit]; }
- (void)mouseUp:(NSEvent *)event {
  if (event.buttonNumber == 0 && !self.controller.mouseInside) {
    [self.controller openMiniPlayer];
  }
}
- (void)rightMouseUp:(NSEvent *)event { [self.controller showContextMenu:event]; }
@end

@implementation AmadeusStatusController

- (instancetype)initWithIconData:(NSData *)iconData callback:(AmadeusMenuBarCallback)callback context:(void *)context {
  self = [super init];
  if (!self) return nil;
  (void)iconData;
  _callback = callback;
  _callbackContext = context;
  AmadeusRegisterBundledFonts();
  _displayTitle = @"Amadeus";
  _stableWorldLine = AmadeusSteinsGateWorldLine;
  _playbackState = 0;
  _resident = YES;

  _statusItem = [[NSStatusBar systemStatusBar] statusItemWithLength:AmadeusCompactWidth];
  NSStatusBarButton *statusButton = _statusItem.button;
  statusButton.title = @"";
  statusButton.image = nil;

  _rootView = [[AmadeusStatusView alloc] initWithFrame:NSMakeRect(0, 0, AmadeusCompactWidth, NSStatusBar.systemStatusBar.thickness)];
  _rootView.controller = self;
  _rootView.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
  [statusButton addSubview:_rootView];

  _titleClipView = [[NSView alloc] initWithFrame:NSMakeRect(8, 1, AmadeusResidentLeftWidth, 20)];
  _titleClipView.wantsLayer = YES;
  _titleClipView.layer.masksToBounds = YES;
  CAGradientLayer *titleMask = [CAGradientLayer layer];
  titleMask.frame = _titleClipView.bounds;
  titleMask.startPoint = CGPointMake(0.0, 0.5);
  titleMask.endPoint = CGPointMake(1.0, 0.5);
  titleMask.colors = @[
    (__bridge id)[NSColor.clearColor CGColor],
    (__bridge id)[NSColor.blackColor CGColor],
    (__bridge id)[NSColor.blackColor CGColor],
    (__bridge id)[NSColor.clearColor CGColor]
  ];
  // Keep an entire CJK glyph inside each fade edge. Smooth marquee motion will
  // necessarily cross the clip boundary; the wider mask prevents a half glyph
  // from looking like lost text while preserving the continuous two-copy loop.
  titleMask.locations = @[@0.0, @0.16, @0.84, @1.0];
  _titleClipView.layer.mask = titleMask;
  _titleLabel = [NSTextField labelWithString:_displayTitle];
  _titleLabel.font = [NSFont systemFontOfSize:13 weight:NSFontWeightRegular];
  _titleLabel.textColor = NSColor.labelColor;
  _titleLabel.lineBreakMode = NSLineBreakByClipping;
  _titleLabel.frame = NSMakeRect(0, 1, AmadeusResidentLeftWidth, 18);
  _titleLabel.wantsLayer = YES;
  [_titleClipView addSubview:_titleLabel];
  [_rootView addSubview:_titleClipView];

  _controlsView = [[NSView alloc] initWithFrame:NSMakeRect(8, 0, AmadeusResidentLeftWidth, 22)];
  _previousButton = [self symbolButton:@"backward.end.fill" label:@"上一首" action:@selector(previous:)];
  _toggleButton = [self symbolButton:@"play.fill" label:@"播放" action:@selector(togglePlayback:)];
  _nextButton = [self symbolButton:@"forward.end.fill" label:@"下一首" action:@selector(next:)];
  _previousButton.frame = NSMakeRect(28, 0, 28, 22);
  _toggleButton.frame = NSMakeRect(52, 0, 28, 22);
  _nextButton.frame = NSMakeRect(76, 0, 28, 22);
  [_controlsView addSubview:_previousButton];
  [_controlsView addSubview:_toggleButton];
  [_controlsView addSubview:_nextButton];
  _controlsView.hidden = YES;
  [_rootView addSubview:_controlsView];

  _worldLineFrameView = [[AmadeusWorldLineFrameView alloc] initWithFrame:NSMakeRect(1, 1, AmadeusInstrumentWidth, 20)];
  _worldLineFrameView.playbackState = _playbackState;
  _worldLineFrameView.worldLine = _stableWorldLine;
  [_rootView addSubview:_worldLineFrameView];

  _worldLineButton = [NSButton buttonWithTitle:@"" target:self action:@selector(openMiniPlayer:)];
  _worldLineButton.bordered = NO;
  _worldLineButton.alignment = NSTextAlignmentCenter;
  _worldLineButton.toolTip = @"FGL 世界线仪表 · 1.048596 · SKULD COMPLETE · 打开 Amadeus 迷你播放器";
  _worldLineButton.accessibilityLabel = @"世界线 1.048596，打开 Amadeus 迷你播放器";
  _worldLineButton.frame = NSMakeRect(1 + AmadeusInstrumentWingWidth, 1, AmadeusWorldLineWidth, 20);
  [_rootView addSubview:_worldLineButton];

  [self buildContextMenu];
  [self setResident:NO reduceMotion:NO];
  return self;
}

- (NSButton *)symbolButton:(NSString *)symbol label:(NSString *)label action:(SEL)action {
  NSImage *image = [NSImage imageWithSystemSymbolName:symbol accessibilityDescription:label];
  NSButton *button = [NSButton buttonWithImage:image target:self action:action];
  button.bordered = NO;
  button.imagePosition = NSImageOnly;
  button.toolTip = label;
  button.accessibilityLabel = label;
  return button;
}

- (void)buildContextMenu {
  _contextMenu = [[NSMenu alloc] initWithTitle:@"Amadeus"];
  [self addMenuItem:@"显示/隐藏主窗口" action:@selector(toggleMainWindow:)];
  [_contextMenu addItem:NSMenuItem.separatorItem];
  [self addMenuItem:@"上一首" action:@selector(previous:)];
  [self addMenuItem:@"播放/暂停" action:@selector(togglePlayback:)];
  [self addMenuItem:@"下一首" action:@selector(next:)];
  [_contextMenu addItem:NSMenuItem.separatorItem];
  [self addMenuItem:@"退出 Amadeus" action:@selector(exitApp:)];
}

- (void)addMenuItem:(NSString *)title action:(SEL)action {
  NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:title action:action keyEquivalent:@""];
  item.target = self;
  [_contextMenu addItem:item];
}

- (void)setResident:(BOOL)resident reduceMotion:(BOOL)reduceMotion {
  if (_resident == resident && _reduceMotion == reduceMotion) return;
  _resident = resident;
  _reduceMotion = reduceMotion;
  _mouseInside = NO;
  _hoverGeneration += 1;
  _statusItem.length = resident ? AmadeusResidentWidth : AmadeusCompactWidth;
  _rootView.frame = NSMakeRect(0, 0, _statusItem.length, NSStatusBar.systemStatusBar.thickness);
  _titleClipView.frame = NSMakeRect(8, 1, AmadeusResidentLeftWidth, 20);
  _titleClipView.layer.mask.frame = _titleClipView.bounds;
  _controlsView.frame = NSMakeRect(8, 0, AmadeusResidentLeftWidth, 22);
  _titleClipView.hidden = !resident;
  _controlsView.hidden = YES;
  _worldLineButton.frame = resident
    ? NSMakeRect(144 + AmadeusInstrumentWingWidth, 1, AmadeusWorldLineWidth, 20)
    : NSMakeRect(1 + AmadeusInstrumentWingWidth, 1, AmadeusWorldLineWidth, 20);
  _worldLineFrameView.frame = resident
    ? NSMakeRect(144, 1, AmadeusInstrumentWidth, 20)
    : NSMakeRect(1, 1, AmadeusInstrumentWidth, 20);
  _worldLineFrameView.reduceMotion = reduceMotion;
  if (_playbackState == 2) {
    if (reduceMotion) [self stopWorldLineAnimationResetting:NO];
    else [self startWorldLineAnimation];
  }
  [self restartMarquee];
}

- (void)updateTitle:(NSString *)title playbackState:(NSInteger)playbackState reduceMotion:(BOOL)reduceMotion {
  NSInteger previousPlaybackState = _playbackState;
  BOOL previousReduceMotion = _reduceMotion;
  _displayTitle = title.length ? title : @"Amadeus";
  _playbackState = playbackState;
  _reduceMotion = reduceMotion;
  NSString *toggleSymbol = playbackState == 2 ? @"pause.fill" : @"play.fill";
  NSString *toggleLabel = playbackState == 2 ? @"暂停" : @"播放";
  _toggleButton.image = [NSImage imageWithSystemSymbolName:toggleSymbol accessibilityDescription:toggleLabel];
  _toggleButton.toolTip = toggleLabel;
  _toggleButton.accessibilityLabel = toggleLabel;
  _worldLineFrameView.playbackState = playbackState;
  _worldLineFrameView.reduceMotion = reduceMotion;
  if (playbackState == 2 && !reduceMotion) {
    if (previousPlaybackState != 2 || previousReduceMotion != reduceMotion) {
      [self startWorldLineAnimation];
    }
  } else {
    [self stopWorldLineAnimationResetting:playbackState == 0];
  }
  [self restartMarquee];
}

- (NSString *)randomWorldLineReading {
  NSArray<NSString *> *worldLines = AmadeusCanonicalWorldLines();
  NSUInteger index = arc4random_uniform((uint32_t)worldLines.count);
  NSString *candidate = worldLines[index];
  if ([candidate isEqualToString:_worldLineFrameView.worldLine] && worldLines.count > 1) {
    candidate = worldLines[(index + 1) % worldLines.count];
  }
  return candidate;
}

- (NSString *)nextWorldLineTarget {
  NSArray<NSString *> *worldLines = AmadeusCanonicalWorldLines();
  NSString *candidate = worldLines[arc4random_uniform((uint32_t)worldLines.count)];
  if ([candidate isEqualToString:_stableWorldLine] && worldLines.count > 1) {
    NSUInteger index = ([worldLines indexOfObject:candidate] + 1) % worldLines.count;
    candidate = worldLines[index];
  }
  return candidate;
}

- (void)displayWorldLine:(NSString *)worldLine {
  if (worldLine.length != 8) return;
  _worldLineFrameView.worldLine = worldLine;
  _worldLineButton.toolTip = [NSString stringWithFormat:@"世界线 %@ · 打开 Amadeus 迷你播放器", worldLine];
  _worldLineButton.accessibilityLabel = [NSString stringWithFormat:@"世界线 %@，打开 Amadeus 迷你播放器", worldLine];
}

- (BOOL)worldLineAnimationIsActive:(NSUInteger)generation {
  return generation == _worldLineGeneration && _playbackState == 2 && !_reduceMotion;
}

- (void)runWorldLineBurstFrame:(NSUInteger)frame target:(NSString *)target generation:(NSUInteger)generation {
  if (![self worldLineAnimationIsActive:generation]) return;
  _worldLineFrameView.shifting = YES;
  [self displayWorldLine:[self randomWorldLineReading]];
  if (frame + 1 < AmadeusWorldLineBurstFrames) {
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(AmadeusWorldLineFrameInterval * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
      [self runWorldLineBurstFrame:frame + 1 target:target generation:generation];
    });
    return;
  }
  _stableWorldLine = target;
  _worldLineFrameView.shifting = NO;
  [self displayWorldLine:target];
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(AmadeusWorldLineRestInterval * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    if (![self worldLineAnimationIsActive:generation]) return;
    [self runWorldLineBurstFrame:0 target:[self nextWorldLineTarget] generation:generation];
  });
}

- (void)startWorldLineAnimation {
  _worldLineGeneration += 1;
  _worldLineFrameView.shifting = YES;
  NSUInteger generation = _worldLineGeneration;
  [self runWorldLineBurstFrame:0 target:[self nextWorldLineTarget] generation:generation];
}

- (void)stopWorldLineAnimationResetting:(BOOL)reset {
  _worldLineGeneration += 1;
  _worldLineFrameView.shifting = NO;
  if (reset) _stableWorldLine = AmadeusSteinsGateWorldLine;
  [self displayWorldLine:_stableWorldLine];
}

- (void)restartMarquee {
  [_titleLabel.layer removeAllAnimations];
  _titleLabel.lineBreakMode = _reduceMotion ? NSLineBreakByTruncatingTail : NSLineBreakByClipping;
  if (!_resident) return;
  NSDictionary *attributes = @{
    NSFontAttributeName: _titleLabel.font,
    NSForegroundColorAttributeName: NSColor.labelColor
  };
  CGFloat textWidth = ceil([_displayTitle sizeWithAttributes:attributes].width);
  CGFloat clipWidth = NSWidth(_titleClipView.bounds);
  if (_reduceMotion) {
    _titleLabel.stringValue = _displayTitle;
    _titleLabel.frame = NSMakeRect(0, 1, clipWidth, 18);
    return;
  }
  NSString *marquee = [NSString stringWithFormat:@"%@ %@", _displayTitle, _displayTitle];
  NSMutableAttributedString *attributed = [[NSMutableAttributedString alloc] initWithString:marquee attributes:attributes];
  NSRange separator = NSMakeRange(_displayTitle.length, 1);
  CGFloat separatorWidth = ceil([@" " sizeWithAttributes:attributes].width);
  [attributed addAttribute:NSKernAttributeName value:@(MAX(0.0, AmadeusMarqueeGap - separatorWidth)) range:separator];
  CGFloat cycleWidth = textWidth + AmadeusMarqueeGap;
  CGFloat marqueeWidth = ceil([attributed size].width) + 4.0;
  _titleLabel.attributedStringValue = attributed;
  _titleLabel.frame = NSMakeRect(0, 1, marqueeWidth, 18);
  NSTimeInterval travel = MAX(1.0, cycleWidth / 30.0);
  CABasicAnimation *animation = [CABasicAnimation animationWithKeyPath:@"transform.translation.x"];
  animation.fromValue = @0.0;
  animation.toValue = @(-cycleWidth);
  animation.duration = travel;
  animation.repeatCount = HUGE_VALF;
  animation.timingFunction = [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionLinear];
  [_titleLabel.layer addAnimation:animation forKey:@"amadeus.marquee"];
}

- (void)mouseDidEnter {
  if (!_resident) return;
  _mouseInside = YES;
  NSUInteger generation = ++_hoverGeneration;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(AmadeusHoverDelay * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    if (self.mouseInside && self.hoverGeneration == generation) {
      self.titleClipView.hidden = YES;
      self.controlsView.hidden = NO;
    }
  });
}

- (void)mouseDidExit {
  if (!_resident) return;
  _mouseInside = NO;
  NSUInteger generation = ++_hoverGeneration;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(AmadeusLeaveDelay * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    if (!self.mouseInside && self.hoverGeneration == generation) {
      self.controlsView.hidden = YES;
      self.titleClipView.hidden = NO;
      [self restartMarquee];
    }
  });
}

- (void)emitAction:(int)action {
  if (!_callback) return;
  NSRect frame = _statusItem.button.window.frame;
  NSScreen *mainScreen = NSScreen.mainScreen;
  CGFloat top = NSHeight(mainScreen.frame) - NSMaxY(frame);
  _callback(action, _callbackContext, NSMinX(frame), top, NSWidth(frame), NSHeight(frame));
}

- (void)openMiniPlayer { [self emitAction:AmadeusActionOpenMiniPlayer]; }
- (void)showContextMenu:(NSEvent *)event { [NSMenu popUpContextMenu:_contextMenu withEvent:event forView:_rootView]; }
- (void)previous:(id)sender { [self emitAction:AmadeusActionPrevious]; }
- (void)togglePlayback:(id)sender { [self emitAction:AmadeusActionTogglePlayback]; }
- (void)next:(id)sender { [self emitAction:AmadeusActionNext]; }
- (void)openMiniPlayer:(id)sender { [self openMiniPlayer]; }
- (void)toggleMainWindow:(id)sender { [self emitAction:AmadeusActionToggleMainWindow]; }
- (void)exitApp:(id)sender { [self emitAction:AmadeusActionExit]; }

@end

void *amadeus_menu_bar_create(const unsigned char *iconBytes, size_t iconLength, AmadeusMenuBarCallback callback, void *context) {
  NSData *iconData = [NSData dataWithBytes:iconBytes length:iconLength];
  AmadeusStatusController *controller = [[AmadeusStatusController alloc] initWithIconData:iconData callback:callback context:context];
  return (__bridge_retained void *)controller;
}

void amadeus_menu_bar_destroy(void *handle) {
  if (!handle) return;
  AmadeusStatusController *controller = (__bridge_transfer AmadeusStatusController *)handle;
  [[NSStatusBar systemStatusBar] removeStatusItem:controller.statusItem];
}

void amadeus_menu_bar_configure(void *handle, bool resident, bool reduceMotion) {
  AmadeusStatusController *controller = (__bridge AmadeusStatusController *)handle;
  [controller setResident:resident reduceMotion:reduceMotion];
}

void amadeus_menu_bar_update(void *handle, const char *title, int playbackState, bool reduceMotion) {
  AmadeusStatusController *controller = (__bridge AmadeusStatusController *)handle;
  NSString *value = title ? [NSString stringWithUTF8String:title] : @"Amadeus";
  [controller updateTitle:value playbackState:playbackState reduceMotion:reduceMotion];
}
